package com.kisanfarm.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.time.Duration;

/**
 * HTTP client wiring for Shiprocket. Only active when
 * {@code kisanfarm.delivery.provider=shiprocket}. Configures explicit connect
 * and read timeouts so upstream latency cannot block request threads.
 */
@Configuration
@ConditionalOnProperty(name = "kisanfarm.delivery.provider", havingValue = "shiprocket")
public class ShiprocketConfig {

    @Bean("shiprocketRestClient")
    RestClient shiprocketRestClient(
            @Value("${kisanfarm.shiprocket.base-url:https://apiv2.shiprocket.in/v1/external}") String baseUrl,
            @Value("${kisanfarm.shiprocket.connect-timeout-ms:5000}") int connectTimeoutMs,
            @Value("${kisanfarm.shiprocket.read-timeout-ms:10000}") int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }
}
