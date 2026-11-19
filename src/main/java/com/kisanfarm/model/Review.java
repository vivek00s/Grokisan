package com.kisanfarm.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.sql.Timestamp;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Review {
    private Long id;
    private Long productId;
    private Long orderId;
    private String orderNumber;
    private String userMobile;
    private String userName;
    private Integer rating;
    private String title;
    private String comment;
    private String city;
    private Boolean verifiedPurchase;
    private String status;
    private Timestamp createdAt;
    private Timestamp updatedAt;
}
