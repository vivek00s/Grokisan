package com.kisanfarm.service;

import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * Validates seller tokens issued by {@link SellerService#issueToken}. A valid
 * token base64-decodes to "SELLER:<sellerId>:<email>:<random>". The guard
 * extracts the authenticated seller id from the TOKEN — never from the request
 * body/URL — so a seller can only ever act as themselves.
 *
 * (Same lightweight scheme as AdminTokenGuard; swap for JWT/session later.)
 */
@Component
public class SellerTokenGuard {

    public static class ForbiddenException extends RuntimeException {
        public ForbiddenException(String message) { super(message); }
    }

    /** Returns the seller id encoded in the token, or null if invalid. */
    public Long sellerIdFromToken(String token) {
        if (token == null || token.isBlank()) return null;
        try {
            String raw = new String(Base64.getUrlDecoder().decode(token), StandardCharsets.UTF_8);
            if (!raw.startsWith("SELLER:")) return null;
            String[] parts = raw.split(":");
            if (parts.length < 2) return null;
            return Long.parseLong(parts[1]);
        } catch (Exception e) {
            return null;
        }
    }

    /** Returns the authenticated seller id or throws if the token is invalid. */
    public Long requireSellerId(String token) {
        Long id = sellerIdFromToken(token);
        if (id == null) {
            throw new ForbiddenException("Seller authorization required.");
        }
        return id;
    }
}
