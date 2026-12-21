package com.kisanfarm.dao;

import com.kisanfarm.model.Review;

import java.util.List;
import java.util.Map;

public interface ReviewDao {
    List<Review> findApprovedByProductId(Long productId);

    Map<String, Object> getProductReviewSummary(Long productId);

    Long save(Review review);

    void updateProductRating(Long productId);

    List<Review> findByOrderNumber(String orderNumber);
}
