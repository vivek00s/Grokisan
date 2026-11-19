package com.kisanfarm.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;

@Service
public class BuyerLoginStore {
    private final JdbcTemplate jdbc;

    public BuyerLoginStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    public void remember(String token, String mobile) {
        jdbc.update("DELETE FROM buyer_logins WHERE expires_at <= CURRENT_TIMESTAMP");
        jdbc.update("""
                INSERT INTO buyer_logins (token_hash, mobile, expires_at)
                VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 DAY))
                """, hash(token), mobile);
    }

    public Optional<String> mobileFor(String authorization) {
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7) {
            return Optional.empty();
        }
        return jdbc.queryForList("""
                SELECT mobile FROM buyer_logins WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP
                """, String.class, hash(authorization.substring(7))).stream().findFirst();
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
