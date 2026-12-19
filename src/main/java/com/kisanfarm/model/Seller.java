package com.kisanfarm.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

/**
 * Seller account/application. Starts PENDING at registration; an admin moves it
 * to ACTIVE (approve), REJECTED (reject), or DEACTIVATED (deactivate).
 *
 * <p>Privacy: the full Aadhaar number is never stored. Only {@code aadhaarLast4}
 * (for display) and {@code aadhaarHash} (a one-way hash, for de-dupe/verify) are
 * persisted, and the raw value is never logged. Documents are referenced by URL.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Seller {
    private Long id;
    private String ownerName;
    private String username;
    private String passwordHash;
    private String email;
    private String phone;
    private String altEmail;
    private String businessName;
    private String businessAddress;

    // Structured pickup warehouse details (for Shiprocket pickup registration)
    private String pickupLocation;
    private String pickupAddress;
    private String pickupCity;
    private String pickupState;
    private String pickupPincode;
    private String pickupPhone;
    private Boolean shiprocketPickupRegistered;
    private String shiprocketPickupError;

    // Identity / verification (AgriBegri model)
    private String aadhaarLast4;
    private String aadhaarHash;
    private String aadhaarDocUrl;
    private String gstNumber;
    private String gstDocUrl;
    private String licenseNumber;
    private String licenseDocUrl;
    private String catalogueDocUrl;    // Product Catalogue / Brochure
    private String priceListDocUrl;    // Price List document

    // Lifecycle
    private String status;              // PENDING | ACTIVE | DEACTIVATED | REJECTED
    private String verificationStatus;  // UNVERIFIED | VERIFIED
    private String rejectReason;
    private Instant createdAt;
    private Instant updatedAt;
}
