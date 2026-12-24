package com.rogerjosemaria.docker_manager.services;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.github.dockerjava.api.DockerClient;
import com.github.dockerjava.api.async.ResultCallback;
import com.github.dockerjava.api.model.Event;
import com.github.dockerjava.api.model.EventType;
import com.rogerjosemaria.docker_manager.models.ContainerEvent;
import com.rogerjosemaria.docker_manager.models.ContainerEvent.Severity;

import jakarta.annotation.PreDestroy;

/**
 * Subscribes to the Docker daemon's container event stream, classifies each
 * event (is this a crash, an intentional stop, a failing health check?) and
 * pushes it to every connected browser over Server-Sent Events.
 *
 * <p>The stream is reconnected automatically with {@code since} set to the
 * last processed event, so a daemon restart or network blip does not lose
 * events.
 */
@Service
public class DockerEventService {

    private static final Logger log = LoggerFactory.getLogger(DockerEventService.class);

    private static final int HISTORY_SIZE = 200;
    /** A kill/oom this close before a die explains the die. */
    private static final long CAUSE_WINDOW_MS = Duration.ofSeconds(30).toMillis();
    /** Unexpected deaths within this window that count as a crash loop. */
    private static final long CRASH_WINDOW_MS = Duration.ofSeconds(60).toMillis();
    private static final int CRASH_LOOP_THRESHOLD = 3;
    /** Don't repeat a crash-loop alert for the same container more often than this. */
    private static final long CRASH_ALERT_COOLDOWN_MS = Duration.ofMinutes(5).toMillis();
    private static final long HEARTBEAT_SECONDS = 20;

    private final DockerClient eventsClient;

    private final Set<SseEmitter> emitters = ConcurrentHashMap.newKeySet();
    private final Deque<ContainerEvent> history = new ArrayDeque<>();

    // Per-container state for classifying "die" events.
    private final Map<String, Long> lastKill = new ConcurrentHashMap<>();
    private final Map<String, Long> lastOom = new ConcurrentHashMap<>();
    private final Map<String, Deque<Long>> recentCrashes = new ConcurrentHashMap<>();
    private final Map<String, Long> lastCrashLoopAlert = new ConcurrentHashMap<>();

    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(
            r -> Thread.ofPlatform().daemon().name("sse-heartbeat").unstarted(r));

    private volatile boolean running;
    private volatile boolean daemonConnected;
    private volatile long lastTimeNano;
    private volatile ResultCallback.Adapter<Event> currentCallback;
    private Thread streamThread;

    public DockerEventService(@Qualifier("dockerEventsClient") DockerClient eventsClient) {
        this.eventsClient = eventsClient;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        running = true;
        lastTimeNano = System.currentTimeMillis() * 1_000_000L; // no replay of old events
        streamThread = Thread.ofPlatform().daemon().name("docker-events").start(this::streamLoop);
        heartbeat.scheduleAtFixedRate(this::sendHeartbeat, HEARTBEAT_SECONDS, HEARTBEAT_SECONDS, TimeUnit.SECONDS);
    }

    @PreDestroy
    public void stop() {
        running = false;
        heartbeat.shutdownNow();
        ResultCallback.Adapter<Event> cb = currentCallback;
        if (cb != null) {
            try {
                cb.close();
            } catch (IOException ignored) {
                // shutting down
            }
        }
        if (streamThread != null) {
            streamThread.interrupt();
        }
        emitters.forEach(SseEmitter::complete);
        emitters.clear();
    }

    // ---------------------------------------------------------------- clients

    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(0L); // never time out; heartbeats detect dead clients
        emitters.add(emitter);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> emitters.remove(emitter));
        emitter.onError(e -> emitters.remove(emitter));
        send(emitter, SseEmitter.event().name("status").data(Map.of("daemon", daemonConnected), MediaType.APPLICATION_JSON));
        return emitter;
    }

    /** Most recent events, newest first. */
    public List<ContainerEvent> recent() {
        synchronized (history) {
            List<ContainerEvent> list = new ArrayList<>(history);
            java.util.Collections.reverse(list);
            return list;
        }
    }

    // ------------------------------------------------------------ the stream

    private void streamLoop() {
        long backoffMs = 1000;
        while (running) {
            ResultCallback.Adapter<Event> callback = new ResultCallback.Adapter<>() {
                @Override
                public void onStart(java.io.Closeable stream) {
                    super.onStart(stream);
                    setDaemonConnected(true);
                }

                @Override
                public void onNext(Event event) {
                    try {
                        handle(event);
                    } catch (RuntimeException e) {
                        log.warn("Failed to process Docker event {}", event, e);
                    }
                }
            };
            currentCallback = callback;
            try (callback) {
                String since = String.valueOf(lastTimeNano / 1_000_000_000L);
                eventsClient.eventsCmd()
                        .withEventTypeFilter(EventType.CONTAINER)
                        .withSince(since)
                        .exec(callback);
                callback.awaitCompletion();
                backoffMs = 1000;
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception e) {
                if (running) {
                    log.warn("Docker event stream failed: {}. Reconnecting in {} ms", e.getMessage(), backoffMs);
                }
            }
            setDaemonConnected(false);
            if (!running) {
                break;
            }
            try {
                Thread.sleep(backoffMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
            backoffMs = Math.min(backoffMs * 2, 30_000);
        }
    }

    private void setDaemonConnected(boolean connected) {
        if (daemonConnected == connected) {
            return;
        }
        daemonConnected = connected;
        broadcast(SseEmitter.event().name("status").data(Map.of("daemon", connected), MediaType.APPLICATION_JSON));
    }

    // -------------------------------------------------------- classification

    private void handle(Event event) {
        Long timeNano = event.getTimeNano();
        if (timeNano == null) {
            timeNano = event.getTime() == null ? System.currentTimeMillis() * 1_000_000L : event.getTime() * 1_000_000_000L;
        }
        // Reconnects replay from the last whole second; skip what we've seen.
        if (timeNano <= lastTimeNano) {
            return;
        }
        lastTimeNano = timeNano;

        String action = event.getAction();
        if (action == null) {
            return;
        }
        Map<String, String> attrs = event.getActor() != null && event.getActor().getAttributes() != null
                ? event.getActor().getAttributes()
                : Map.of();
        String containerId = event.getId() != null ? event.getId()
                : event.getActor() != null ? event.getActor().getId() : null;
        if (containerId == null) {
            return;
        }
        long time = timeNano / 1_000_000L;
        String name = attrs.getOrDefault("name", containerId.substring(0, Math.min(12, containerId.length())));
        String image = attrs.getOrDefault("image", "");
        String eventId = timeNano + "-" + containerId.substring(0, Math.min(12, containerId.length())) + "-";

        if (action.startsWith("health_status")) {
            String health = action.substring(action.indexOf(':') + 1).trim();
            switch (health) {
                case "unhealthy" -> publish(new ContainerEvent(eventId + "unhealthy", containerId, name, image,
                        "unhealthy", Severity.CRITICAL, "health check is failing", null, time));
                case "healthy" -> publish(new ContainerEvent(eventId + "healthy", containerId, name, image,
                        "healthy", Severity.INFO, "health check passing", null, time));
                default -> { /* "starting": not interesting */ }
            }
            return;
        }

        switch (action) {
            case "kill" -> lastKill.put(containerId, time);
            case "oom" -> lastOom.put(containerId, time);
            case "die" -> handleDie(eventId, containerId, name, image, attrs.get("exitCode"), time);
            case "start" -> publish(info(eventId, containerId, name, image, "start", "started", time));
            case "restart" -> publish(info(eventId, containerId, name, image, "restart", "restarted", time));
            case "pause" -> publish(info(eventId, containerId, name, image, "pause", "paused", time));
            case "unpause" -> publish(info(eventId, containerId, name, image, "unpause", "resumed", time));
            case "create" -> publish(info(eventId, containerId, name, image, "create", "created", time));
            case "rename" -> publish(info(eventId, containerId, name, image, "rename", "renamed", time));
            case "destroy" -> {
                publish(info(eventId, containerId, name, image, "destroy", "removed", time));
                lastKill.remove(containerId);
                lastOom.remove(containerId);
                recentCrashes.remove(containerId);
                lastCrashLoopAlert.remove(containerId);
            }
            default -> { /* stop (covered by die), exec_*, attach, resize, top, ... */ }
        }
    }

    private void handleDie(String eventId, String containerId, String name, String image, String exitCodeAttr, long time) {
        Integer exitCode = parseInt(exitCodeAttr);
        String codeText = exitCode == null ? "" : " (exit code " + exitCode + ")";

        Long oomAt = lastOom.remove(containerId);
        Long killAt = lastKill.remove(containerId);
        boolean oom = oomAt != null && time - oomAt <= CAUSE_WINDOW_MS;
        boolean killed = killAt != null && time - killAt <= CAUSE_WINDOW_MS;

        Severity severity;
        String message;
        boolean unexpected;
        if (oom) {
            severity = Severity.CRITICAL;
            message = "killed: out of memory" + codeText;
            unexpected = true;
        } else if (killed) {
            // docker stop / docker kill / the UI's stop button
            severity = Severity.INFO;
            message = "stopped" + codeText;
            unexpected = false;
        } else if (exitCode != null && exitCode != 0) {
            severity = Severity.CRITICAL;
            message = "crashed" + codeText;
            unexpected = true;
        } else {
            severity = Severity.WARNING;
            message = "exited" + codeText;
            unexpected = true;
        }

        if (unexpected && isCrashLoop(containerId, time)) {
            Long lastAlert = lastCrashLoopAlert.get(containerId);
            int deaths = recentCrashes.get(containerId).size();
            if (lastAlert == null || time - lastAlert > CRASH_ALERT_COOLDOWN_MS) {
                lastCrashLoopAlert.put(containerId, time);
                publish(new ContainerEvent(eventId + "crash-loop", containerId, name, image, "crash-loop",
                        Severity.CRITICAL, "crash loop: died " + deaths + " times in the last minute", exitCode, time));
            }
            // Already alerted for the loop: keep individual deaths in the timeline only.
            severity = Severity.INFO;
        }

        publish(new ContainerEvent(eventId + "die", containerId, name, image, "die", severity, message, exitCode, time));
    }

    private boolean isCrashLoop(String containerId, long time) {
        Deque<Long> deaths = recentCrashes.computeIfAbsent(containerId, k -> new ArrayDeque<>());
        synchronized (deaths) {
            deaths.addLast(time);
            while (!deaths.isEmpty() && time - deaths.peekFirst() > CRASH_WINDOW_MS) {
                deaths.removeFirst();
            }
            return deaths.size() >= CRASH_LOOP_THRESHOLD;
        }
    }

    private static ContainerEvent info(String eventId, String containerId, String name, String image,
            String action, String message, long time) {
        return new ContainerEvent(eventId + action, containerId, name, image, action, Severity.INFO, message, null, time);
    }

    private static Integer parseInt(String value) {
        try {
            return value == null ? null : Integer.valueOf(value);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    // ------------------------------------------------------------ fan-out

    private void publish(ContainerEvent event) {
        synchronized (history) {
            history.addLast(event);
            while (history.size() > HISTORY_SIZE) {
                history.removeFirst();
            }
        }
        if (event.severity() != Severity.INFO) {
            log.info("Container alert [{}] {}: {}", event.severity(), event.name(), event.message());
        }
        broadcast(SseEmitter.event().name("container").id(event.id()).data(event, MediaType.APPLICATION_JSON));
    }

    private void sendHeartbeat() {
        broadcast(SseEmitter.event().comment("ping"));
    }

    private void broadcast(SseEmitter.SseEventBuilder builder) {
        for (SseEmitter emitter : emitters) {
            send(emitter, builder);
        }
    }

    private void send(SseEmitter emitter, SseEmitter.SseEventBuilder builder) {
        try {
            emitter.send(builder);
        } catch (IOException | IllegalStateException e) {
            // Client went away; drop it quietly.
            emitters.remove(emitter);
            emitter.completeWithError(e);
        }
    }
}
