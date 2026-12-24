package com.rogerjosemaria.docker_manager.models;

/**
 * A container lifecycle event, already classified for the UI.
 *
 * @param id            unique event id (daemon nano timestamp + container id + action)
 * @param containerId   full container id
 * @param name          container name (without leading slash)
 * @param image         image the container runs
 * @param action        normalized action: start, stop, die, restart, create,
 *                      destroy, pause, unpause, healthy, unhealthy, crash-loop
 * @param severity      INFO (timeline only), WARNING or CRITICAL (notify)
 * @param message       human-readable summary, e.g. "crashed (exit code 1)"
 * @param exitCode      exit code for die events, otherwise null
 * @param time          event time in epoch milliseconds
 */
public record ContainerEvent(
        String id,
        String containerId,
        String name,
        String image,
        String action,
        Severity severity,
        String message,
        Integer exitCode,
        long time) {

    public enum Severity {
        INFO, WARNING, CRITICAL
    }
}
