package com.rogerjosemaria.docker_manager.controllers;

import java.util.List;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.rogerjosemaria.docker_manager.models.ContainerEvent;
import com.rogerjosemaria.docker_manager.services.DockerEventService;

import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/events")
@RequiredArgsConstructor
public class DockerEventController {

    private final DockerEventService dockerEventService;

    /**
     * Live container events as Server-Sent Events.
     * Named events: {@code status} ({"daemon": true|false}) and
     * {@code container} (a {@link ContainerEvent}).
     */
    @GetMapping(value = "", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(HttpServletResponse response) {
        // Tell reverse proxies (nginx, the Next.js dev proxy) not to buffer.
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        return dockerEventService.subscribe();
    }

    /** Recent events (newest first), so the UI can show history after a reload. */
    @GetMapping("/recent")
    public List<ContainerEvent> recent() {
        return dockerEventService.recent();
    }
}
