package com.kisanfarm.dao;

import com.kisanfarm.model.Product;

import java.util.List;
import java.util.Optional;

/**
 * Data access contract for products.
 */
public interface ProductDao {

    List<Product> findAll();

    /** Buyer catalog: only products that are APPROVED (admin products or
     *  seller products an admin has approved). */
    List<Product> findAllApproved();

    Optional<Product> findApprovedById(Long id);

    Optional<Product> findById(Long id);

    /** All products owned by one seller (any approval status). */
    List<Product> findBySellerId(Long sellerId);

    /** Admin view: all products with the owning seller's business/owner name
     *  (null for admin/platform products). Returns rows as maps to avoid
     *  polluting the Product model with a transient join field. */
    List<java.util.Map<String, Object>> findAllWithSellerName();

    int updateApprovalStatus(Long id, String expectedStatus, String newStatus);

    int updateApprovalDetails(Long id, String status, String rejectionReason, String reviewedBy);

    Long save(Product product);

    int update(Product product);

    int deleteById(Long id);
}
