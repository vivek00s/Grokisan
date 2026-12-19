package com.kisanfarm.dao;

import com.kisanfarm.model.Seller;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface SellerDao {
    Long save(Seller seller);

    Optional<Seller> findById(Long id);

    Optional<Seller> findByEmail(String email);

    Optional<Seller> findByUsername(String username);

    List<Seller> findAll();

    /** List sellers filtered by status (PENDING/ACTIVE/DEACTIVATED/REJECTED), newest first. */
    List<Seller> findByStatus(String status);

    List<AuditEntry> findAuditBySellerId(Long sellerId);

    int countByStatus(String status);

    /** Update lifecycle status + verification + reject reason. */
    int updateStatus(Long id, String status, String verificationStatus, String rejectReason);

    /** Admin edit of editable profile fields (not identity hashes). */
    int updateDetails(Seller seller);

    /** Persist Shiprocket pickup location registration status. */
    int updatePickupRegistration(Long id, String pickupLocation, boolean registered, String error);

    /** Record an admin action in the seller_audit table. */
    void insertAudit(Long sellerId, String action, String oldStatus, String newStatus,
                     String reason, String performedBy);

    record AuditEntry(Long id, Long sellerId, String action, String oldStatus, String newStatus,
                      String reason, String performedBy, Instant createdAt) {}
}
