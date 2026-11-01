package com.kisanfarm.service;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

/**
 * Production OTP provider backed by <a href="https://2factor.in">2Factor.in</a>
 * using its AUTOGEN flow. Enabled when {@code kisanfarm.otp.provider=twofactor}.
 *
 * <p>Flow:
 * <ol>
 *   <li><b>send</b> → {@code GET {base}/{apiKey}/SMS/{countryCode+mobile}/AUTOGEN}.
 *       2Factor generates the OTP, delivers the SMS, and returns a <i>session id</i>
 *       (the {@code Details} field). We store only that session id — the raw OTP
 *       is owned by 2Factor and never touches our database.</li>
 *   <li><b>verify</b> → {@code GET {base}/{apiKey}/SMS/VERIFY/{sessionId}/{otp}}.
 *       Returns {@code Status=Success} when the code matches.</li>
 * </ol>
 *
 * <p>The API key is read from the backend environment ({@code TWOFACTOR_API_KEY})
 * and is never exposed to the frontend, logged, or committed to Git.
 *
 * <p>Dependencies are constructor-injected (api key, base url, country code and a
 * {@link RestClient.Builder}) so the HTTP layer can be mocked in unit tests.
 */
@Component
@ConditionalOnProperty(name = "kisanfarm.otp.provider", havingValue = "twofactor")
public class TwoFactorOtpProvider implements OtpProvider {

    private static final Logger log = LoggerFactory.getLogger(TwoFactorOtpProvider.class);

    private final String apiKey;
    private final String baseUrl;
    private final String defaultCountryCode;
    private final RestClient http;

    /** Raised when 2Factor cannot deliver / verify so AuthService can surface a clean message. */
    public static class OtpDeliveryException extends RuntimeException {
        public OtpDeliveryException(String message) { super(message); }
    }

    public TwoFactorOtpProvider(
            @Value("${kisanfarm.twofactor.api-key:}") String apiKey,
            @Value("${kisanfarm.twofactor.base-url:https://2factor.in/API/V1}") String baseUrl,
            @Value("${kisanfarm.twofactor.default-country-code:+91}") String defaultCountryCode,
            RestClient.Builder builder) {
        this.apiKey = apiKey;
        this.baseUrl = baseUrl;
        this.defaultCountryCode = defaultCountryCode;
        this.http = builder.baseUrl(baseUrl).build();
    }

    @PostConstruct
    void init() {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException(
                    "2Factor OTP provider is active but TWOFACTOR_API_KEY is not set.");
        }
        log.info("2Factor OTP provider initialized (AUTOGEN).");
    }

    @Override
    public String name() {
        return "twofactor";
    }

    @Override
    public SendResult send(String mobile) {
        String number = toApiNumber(mobile);
        try {
            Map<?, ?> body = http.get()
                    .uri("/{key}/SMS/{mobile}/AUTOGEN", apiKey, number)
                    .retrieve()
                    .body(Map.class);
            String status = str(body, "Status");
            String details = str(body, "Details");
            if (!"Success".equalsIgnoreCase(status)) {
                log.warn("2Factor send failed: status={} details={}", status, details);
                throw new OtpDeliveryException("Could not send OTP. Please try again.");
            }
            // 'Details' is the session id used to verify later.
            return new SendResult(details);
        } catch (OtpDeliveryException e) {
            throw e;
        } catch (Exception e) {
            log.warn("2Factor send error: {}", e.getMessage());
            throw new OtpDeliveryException("Could not send OTP right now. Please try again.");
        }
    }

    @Override
    public boolean verify(String mobile, String code, SendResult ctx) {
        if (ctx == null || ctx.providerRef() == null || ctx.providerRef().isBlank()) {
            return false;
        }
        if (code == null || code.isBlank()) {
            return false;
        }
        try {
            Map<?, ?> body = http.get()
                    .uri("/{key}/SMS/VERIFY/{sessionId}/{otp}", apiKey, ctx.providerRef(), code.trim())
                    .retrieve()
                    .body(Map.class);
            // Success + "OTP Matched"; any mismatch/expiry returns Status=Error.
            return "Success".equalsIgnoreCase(str(body, "Status"));
        } catch (Exception e) {
            // Invalid/expired OTP or a transport error: fail closed.
            log.debug("2Factor verify returned non-success: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 2Factor expects the number with its country code digits, e.g. a 10-digit
     * Indian number 9999988888 becomes 919999988888. Already-prefixed numbers
     * (12 digits starting with 91, or a leading +) are normalized to that form.
     */
    private String toApiNumber(String mobile) {
        if (mobile == null) return null;
        String digits = mobile.replaceAll("[^0-9]", "");
        String cc = defaultCountryCode == null ? "" : defaultCountryCode.replaceAll("[^0-9]", "");
        if (digits.length() == 10) {
            return cc + digits;
        }
        return digits; // already includes a country code
    }

    private static String str(Map<?, ?> body, String key) {
        if (body == null) return null;
        Object v = body.get(key);
        return v == null ? null : String.valueOf(v);
    }
}
