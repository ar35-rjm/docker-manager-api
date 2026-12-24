package com.rogerjosemaria.docker_manager.config;

import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

import com.github.dockerjava.api.DockerClient;
import com.github.dockerjava.core.DefaultDockerClientConfig;
//import com.github.dockerjava.core.DockerClientBuilder;
import com.github.dockerjava.core.DockerClientImpl;
import com.github.dockerjava.zerodep.ZerodepDockerHttpClient;
import com.github.dockerjava.transport.DockerHttpClient;

@Configuration
public class DockerClientConfig {

    // Fixed missing '}' and provided default fallback
    @Value("${docker.socket.path:unix:///var/run/docker.sock}")
    private String dockerSocketPath;

    @Bean
    @Primary
    public DockerClient dockerClient() {
        DefaultDockerClientConfig.Builder configBuilder = DefaultDockerClientConfig
                .createDefaultConfigBuilder();

        if (this.dockerSocketPath != null && !this.dockerSocketPath.isBlank()) {
            configBuilder.withDockerHost(this.dockerSocketPath)
                         .withDockerTlsVerify(false);
        }

        DefaultDockerClientConfig config = configBuilder.build();

        // Build the HTTP client with explicit timeouts
        DockerHttpClient httpClient = new ZerodepDockerHttpClient.Builder()
                .dockerHost(config.getDockerHost())
                .sslConfig(config.getSSLConfig())
                .maxConnections(100)
                .connectionTimeout(Duration.ofSeconds(30))
                .responseTimeout(Duration.ofSeconds(45))
                .build();

        // Pass built 'config' (not 'configBuilder')
        return DockerClientImpl.getInstance(config, httpClient);
    }

    /**
     * Separate client for the long-lived event stream. No response timeout is
     * set, so an idle stream (no container activity) is not cut off after the
     * 45s used for regular requests. It also keeps the stream from occupying
     * a connection in the main client's pool.
     */
    @Bean
    public DockerClient dockerEventsClient() {
        DefaultDockerClientConfig.Builder configBuilder = DefaultDockerClientConfig
                .createDefaultConfigBuilder();
        if (this.dockerSocketPath != null && !this.dockerSocketPath.isBlank()) {
            configBuilder.withDockerHost(this.dockerSocketPath)
                         .withDockerTlsVerify(false);
        }
        DefaultDockerClientConfig config = configBuilder.build();

        DockerHttpClient httpClient = new ZerodepDockerHttpClient.Builder()
                .dockerHost(config.getDockerHost())
                .sslConfig(config.getSSLConfig())
                .maxConnections(2)
                .connectionTimeout(Duration.ofSeconds(30))
                .build();

        return DockerClientImpl.getInstance(config, httpClient);
    }

    /**
     * Image pulls can run for minutes, so they are executed on a small
     * dedicated thread pool instead of blocking HTTP request threads.
     */
    @Bean(destroyMethod = "shutdown")
    public ExecutorService dockerPullExecutor() {
        return Executors.newFixedThreadPool(3, this::newPullThread);
    }

    private Thread newPullThread(Runnable runnable) {
        Thread thread = new Thread(runnable, "docker-pull-" + PULL_THREAD_COUNTER.incrementAndGet());
        thread.setDaemon(true);
        return thread;
    }

    private static final AtomicInteger PULL_THREAD_COUNTER = new AtomicInteger();
}