package com.kisanfarm.controller;

import com.kisanfarm.dao.ReviewDao;
import com.kisanfarm.model.Review;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import com.kisanfarm.service.FileStorageService;
import com.kisanfarm.service.BuyerLoginStore;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.*;

@RestController
@RequestMapping("/api/reviews")
@CrossOrigin
public class ReviewController {

    @Value("${kisanfarm.review-video-dir:review-video-storage}")
    private Path videoDirectory = Path.of("review-video-storage");

    private final ReviewDao reviewDao;

    private final JdbcTemplate jdbc;

    private final BuyerLoginStore buyerLogins;

    public ReviewController(ReviewDao reviewDao, JdbcTemplate jdbc, BuyerLoginStore buyerLogins) {
        this.buyerLogins = buyerLogins;
        this.jdbc = jdbc;
        this.reviewDao = reviewDao;
    }

    @GetMapping("/product/{productId}")
    public ResponseEntity<Map<String, Object>> getProductReviews(@PathVariable("productId") Long productId) {
        Map<String, Object> summary = reviewDao.getProductReviewSummary(productId);
        List<Review> reviews = reviewDao.findApprovedByProductId(productId);

        Map<String, Object> response = new HashMap<>(summary);
        Map<Long, List<Map<String, Object>>> mediaByReview = new HashMap<>();
        jdbc.query("""
                SELECT m.review_id, m.id, m.content_type FROM review_media m
                JOIN product_reviews r ON r.id = m.review_id
                WHERE r.product_id = ? AND r.status = 'APPROVED' ORDER BY m.id
                """, rs -> {
            mediaByReview.computeIfAbsent(rs.getLong("review_id"), key -> new ArrayList<>())
                    .add(Map.of("url", "/api/reviews/media/" + rs.getLong("id"), "type", rs.getString("content_type")));
        }, productId);
        response.put("mediaByReview", mediaByReview);
        response.put("reviews", reviews);
        return ResponseEntity.ok(response);
    }

    @PostMapping
    public ResponseEntity<?> submitReview(@RequestBody Map<String, Object> body) {
        try {
            Long productId = body.get("productId") != null ? Long.valueOf(body.get("productId").toString()) : null;
            if (productId == null) {
                return ResponseEntity.badRequest().body(Map.of("message", "Product ID is required"));
            }

            Integer rating = body.get("rating") != null ? Integer.valueOf(body.get("rating").toString()) : null;
            if (rating == null || rating < 1 || rating > 5) {
                return ResponseEntity.badRequest().body(Map.of("message", "Rating must be between 1 and 5 stars"));
            }

            String userName = body.get("userName") != null ? body.get("userName").toString().trim() : "";
            if (userName.isBlank()) {
                userName = "GrowKisan Customer";
            }

            String comment = body.get("comment") != null ? body.get("comment").toString().trim() : "";
            if (comment.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Review comment cannot be empty"));
            }

            String title = body.get("title") != null ? body.get("title").toString().trim() : null;
            String city = body.get("city") != null ? body.get("city").toString().trim() : null;
            String userMobile = body.get("userMobile") != null ? body.get("userMobile").toString().trim() : null;
            String orderNumber = body.get("orderNumber") != null ? body.get("orderNumber").toString().trim() : null;

            Review review = Review.builder()
                    .productId(productId)
                    .orderNumber(orderNumber)
                    .userMobile(userMobile)
                    .userName(userName)
                    .rating(rating)
                    .title(title)
                    .comment(comment)
                    .city(city)
                    .verifiedPurchase(true)
                    .status("APPROVED")
                    .build();

            Long reviewId = reviewDao.save(review);
            review.setId(reviewId);

            // Update product aggregated rating and review count
            reviewDao.updateProductRating(productId);

            Map<String, Object> updatedSummary = reviewDao.getProductReviewSummary(productId);
            Map<String, Object> resp = new HashMap<>(updatedSummary);
            resp.put("savedReview", review);
            resp.put("message", "Thank you! Your rating and review have been submitted.");
            return ResponseEntity.status(HttpStatus.CREATED).body(resp);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Failed to submit review: " + e.getMessage()));
        }
    }

    @PostMapping(value = "/with-media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional(rollbackFor = IOException.class)
    public ResponseEntity<?> submitWithMedia(@RequestPart("review") Map<String, Object> body,
                                              @RequestPart("files") List<MultipartFile> files) throws IOException {
        if (files.isEmpty() || files.size() > 4) {
            return ResponseEntity.badRequest().body(Map.of("message", "Choose up to four photos or videos in any combination."));
        }
        Integer matches = jdbc.queryForObject("""
                SELECT COUNT(*) FROM orders o JOIN order_items i ON i.order_id = o.id
                WHERE o.order_number = ? AND i.product_id = ? AND o.status NOT IN ('CANCELLED','FAILED')
                """, Integer.class, body.get("orderNumber"), body.get("productId"));
        if (matches == null || matches == 0) {
            return ResponseEntity.badRequest().body(Map.of("message", "Add review media from the order containing this product."));
        }
        List<String> types = validateFiles(files);
        ResponseEntity<?> result = submitReview(body);
        if (!result.getStatusCode().is2xxSuccessful()) {
            org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            return result;
        }
        Review review = (Review) ((Map<?, ?>) result.getBody()).get("savedReview");
        saveFiles(review.getId(), files, types);
        return result;
    }

    private static List<String> validateFiles(List<MultipartFile> files) throws IOException {
        List<String> types = new ArrayList<>();
        for (MultipartFile file : files) {
            if (file.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Empty attachments cannot be uploaded.");
            }
            try (var input = file.getInputStream()) {
                byte[] header = input.readNBytes(256);
                String type = reviewMediaType(header, file);
                if (type == null) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use JPG, PNG, WebP, MP4 or WebM files.");
                }
                int limit = type.startsWith("video/") ? 64 : 8;
                if (file.getSize() > limit * 1024L * 1024) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File exceeds the " + limit + " MB limit.");
                }
                types.add(type);
            }
        }
        return types;
    }

    private void saveFiles(long reviewId, List<MultipartFile> files, List<String> types) throws IOException {
        for (int i = 0; i < files.size(); i++) {
            if (types.get(i).startsWith("video/")) {
                Files.createDirectories(videoDirectory);
                String key = UUID.randomUUID().toString();
                Path target = videoDirectory.resolve(key).toAbsolutePath();
                deleteAfterTransaction(target, TransactionSynchronization.STATUS_ROLLED_BACK);
                files.get(i).transferTo(target);
                jdbc.update("INSERT INTO review_media (review_id, content_type, content, storage_key) VALUES (?, ?, ?, ?)",
                        reviewId, types.get(i), new byte[0], key);
                continue;
            }
            jdbc.update("INSERT INTO review_media (review_id, content_type, content) VALUES (?, ?, ?)",
                    reviewId, types.get(i), files.get(i).getBytes());
        }
    }

    private static void deleteAfterTransaction(Path file, int statusToDelete) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == statusToDelete) {
                    try {
                        Files.deleteIfExists(file);
                    } catch (IOException ex) {
                        org.slf4j.LoggerFactory.getLogger(ReviewController.class).warn("Could not remove review video {}", file, ex);
                    }
                }
            }
        });
    }

    @PutMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional(rollbackFor = IOException.class)
    public ResponseEntity<?> editReview(@PathVariable("id") long id,
            @RequestPart("review") Map<String, Object> body,
            @RequestPart(value = "files", required = false) List<MultipartFile> uploads,
            @RequestParam(value = "remove", required = false) List<Long> remove,
            jakarta.servlet.http.HttpServletRequest request) throws IOException {
        var buyerMobile = buyerLogins.mobileFor(request.getHeader("Authorization"));
        if (buyerMobile.isEmpty()) {
            return ResponseEntity.status(401).body(Map.of("message", "Sign in again to edit your review."));
        }
        var productIds = jdbc.queryForList("""
                SELECT r.product_id FROM product_reviews r JOIN orders o ON o.order_number = r.order_number
                WHERE r.id = ? AND o.user_mobile = ? AND (r.user_mobile IS NULL OR r.user_mobile = o.user_mobile)
                AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.product_id = r.product_id)
                FOR UPDATE
                """, Long.class, id, buyerMobile.get());
        if (productIds.isEmpty()) return ResponseEntity.status(403).body(Map.of("message", "This review belongs to another order."));
        Object rating = body.get("rating");
        String comment = Objects.toString(body.get("comment"), "").trim();
        if (!String.valueOf(rating).matches("[1-5]") || comment.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Select a rating and enter your review."));
        }
        List<MultipartFile> files = uploads == null ? List.of() : uploads;
        var existing = jdbc.queryForList("SELECT id FROM review_media WHERE review_id = ?", Long.class, id);
        var removed = remove == null ? Set.<Long>of() : new HashSet<>(remove);
        if (!existing.containsAll(removed) || existing.size() - removed.size() + files.size() > 4) {
            return ResponseEntity.badRequest().body(Map.of("message", "Check the selected attachments. A review can include up to four."));
        }
        var types = validateFiles(files);
        for (long mediaId : removed) {
            String key = jdbc.queryForObject("SELECT storage_key FROM review_media WHERE review_id = ? AND id = ?", String.class, id, mediaId);
            jdbc.update("DELETE FROM review_media WHERE review_id = ? AND id = ?", id, mediaId);
            if (key != null) deleteAfterTransaction(videoDirectory.resolve(key), TransactionSynchronization.STATUS_COMMITTED);
        }
        saveFiles(id, files, types);
        jdbc.update("UPDATE product_reviews SET rating=?, comment=?, title=?, city=?, user_name=? WHERE id=?",
                rating, comment, body.get("title"), body.get("city"), body.get("userName"), id);
        reviewDao.updateProductRating(productIds.get(0));
        return ResponseEntity.ok(Map.of("message", "Review updated."));
    }

    private static String reviewMediaType(byte[] header, MultipartFile file) {
        if (FileStorageService.matchesImageSignature("jpg", header)) return "image/jpeg";
        if (FileStorageService.matchesImageSignature("png", header)) return "image/png";
        if (FileStorageService.matchesImageSignature("webp", header)) return "image/webp";
        // Browsers may send application/octet-stream when the OS has no MIME mapping.
        String name = Objects.toString(file.getOriginalFilename(), "").toLowerCase(Locale.ROOT);
        String type = Objects.toString(file.getContentType(), "").split(";", 2)[0].trim();
        if ((name.endsWith(".mp4") || "video/mp4".equalsIgnoreCase(type)) && header.length >= 12 && header[4] == 'f'
                && header[5] == 't' && header[6] == 'y' && header[7] == 'p') return "video/mp4";
        if ((name.endsWith(".webm") || "video/webm".equalsIgnoreCase(type)) && header.length >= 8 && header[0] == 0x1a && header[1] == 0x45
                && header[2] == (byte) 0xdf && header[3] == (byte) 0xa3
                && new String(header, StandardCharsets.ISO_8859_1).contains("webm")) return "video/webm";
        return null;
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> reviewError(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode())
                .body(Map.of("message", Objects.toString(ex.getReason(), "Review attachment unavailable.")));
    }

    @GetMapping("/media/{id}")
    public ResponseEntity<Resource> media(@PathVariable("id") long id) {
        return jdbc.query("""
                SELECT m.content_type, m.content, m.storage_key FROM review_media m JOIN product_reviews r ON r.id = m.review_id
                WHERE m.id = ? AND r.status = 'APPROVED'
                """, (rs, row) -> ResponseEntity.ok()
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(rs.getString("content_type")))
                .<Resource>body(rs.getString("storage_key") == null ? new ByteArrayResource(rs.getBytes("content"))
                        : new FileSystemResource(videoDirectory.resolve(rs.getString("storage_key")))), id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @GetMapping("/order/{orderNumber}")
    public ResponseEntity<Map<String, Object>> getReviewedProductIdsForOrder(@PathVariable("orderNumber") String orderNumber) {
        List<Review> list = reviewDao.findByOrderNumber(orderNumber);
        Map<Long, List<Map<String,Object>>> attachments = new HashMap<>();
        jdbc.query("""
                SELECT m.review_id, m.id, m.content_type FROM review_media m
                JOIN product_reviews r ON r.id = m.review_id WHERE r.order_number = ? ORDER BY m.id
                """, rs -> {
            long id = rs.getLong("id");
            attachments.computeIfAbsent(rs.getLong("review_id"), key -> new ArrayList<>())
                    .add(Map.of("id", id, "type", rs.getString("content_type"), "url", "/api/reviews/media/" + id));
        }, orderNumber);
        Set<Long> reviewedProductIds = new HashSet<>();
        for (Review r : list) {
            if (r.getProductId() != null) {
                reviewedProductIds.add(r.getProductId());
            }
        }
        return ResponseEntity.ok(Map.of(
                "orderNumber", orderNumber,
                "reviewedProductIds", reviewedProductIds,
                "mediaByReview", attachments,
                "reviews", list
        ));
    }
}
