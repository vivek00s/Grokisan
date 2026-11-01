package com.kisanfarm.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Development OTP provider. Generates a 6-digit code, logs it to the console
 * (so you can test without a real SMS gateway), and keeps it in memory keyed by
 * a generated session id. Enabled when kisanfarm.otp.provider=mock (the default).
 *
 * <p>Mirrors the real provider's contract: {@link #send} returns a session id as
 * the {@code providerRef}; {@link #verify} looks the code up by that id. The raw
 * OTP is never persisted to the database.
 */
@Component
@ConditionalOnProperty(name = "kisanfarm.otp.provider", havingValue = "mock", matchIfMissing = true)
public class MockOtpProvider implements OtpProvider {

    private static final Logger log = LoggerFactory.getLogger(MockOtpProvider.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    // session id -> code. In-memory only; fine for local development.
    private final Map<String, String> codes = new ConcurrentHashMap<>();

    @Override
    public String name() {
        return "mock";
    }

    @Override
    public SendResult send(String mobile) {
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        String sessionId = "mock-" + Long.toHexString(RANDOM.nextLong());
        codes.put(sessionId, code);
        // Dev convenience: print the OTP. (Never do this in production.)
        log.info("[MOCK OTP] code for mobile ending {} = {}", tail(mobile), code);
        return new SendResult(sessionId);
    }

    @Override
    public boolean verify(String mobile, String code, SendResult ctx) {
        if (ctx == null || ctx.providerRef() == null) return false;
        String expected = codes.get(ctx.providerRef());
        if (expected == null) return false;
        boolean ok = constantTimeEquals(expected, code == null ? "" : code.trim());
        if (ok) codes.remove(ctx.providerRef()); // single use
        return ok;
    }

    private static String tail(String mobile) {
        return mobile != null && mobile.length() >= 2 ? mobile.substring(mobile.length() - 2) : "**";
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length()) return false;
        int r = 0;
        for (int i = 0; i < a.length(); i++) r |= a.charAt(i) ^ b.charAt(i);
        return r == 0;
    }
}
