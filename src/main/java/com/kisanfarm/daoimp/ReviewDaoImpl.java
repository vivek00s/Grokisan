package com.kisanfarm.daoimp;

import com.kisanfarm.dao.ReviewDao;
import com.kisanfarm.model.Review;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class ReviewDaoImpl implements ReviewDao {

    private final JdbcTemplate jdbc;

    public ReviewDaoImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final RowMapper<Review> ROW_MAPPER = (rs, rowNum) -> Review.builder()
            .id(rs.getLong("id"))
            .productId(rs.getLong("product_id"))
            .orderId(rs.getObject("order_id", Long.class))
            .orderNumber(rs.getString("order_number"))
            .userMobile(rs.getString("user_mobile"))
            .userName(rs.getString("user_name"))
            .rating(rs.getInt("rating"))
            .title(rs.getString("title"))
            .comment(rs.getString("comment"))
            .city(rs.getString("city"))
            .verifiedPurchase(rs.getBoolean("verified_purchase"))
            .status(rs.getString("status"))
            .createdAt(rs.getTimestamp("created_at"))
            .updatedAt(rs.getTimestamp("updated_at"))
            .build();

    @Override
    public List<Review> findApprovedByProductId(Long productId) {
        String sql = "SELECT * FROM product_reviews WHERE product_id = ? AND status = 'APPROVED' ORDER BY created_at DESC";
        return jdbc.query(sql, ROW_MAPPER, productId);
    }

    @Override
    public Map<String, Object> getProductReviewSummary(Long productId) {
        String aggSql = "SELECT COUNT(*) as total_count, COALESCE(AVG(rating), 0) as avg_rating " +
                "FROM product_reviews WHERE product_id = ? AND status = 'APPROVED'";
        Map<String, Object> agg = jdbc.queryForMap(aggSql, productId);
        long count = ((Number) agg.get("total_count")).longValue();
        double avg = ((Number) agg.get("avg_rating")).doubleValue();

        String breakdownSql = "SELECT rating, COUNT(*) as cnt FROM product_reviews " +
                "WHERE product_id = ? AND status = 'APPROVED' GROUP BY rating";
        Map<Integer, Long> breakdown = new HashMap<>();
        for (int i = 1; i <= 5; i++) {
            breakdown.put(i, 0L);
        }
        jdbc.query(breakdownSql, rs -> {
            breakdown.put(rs.getInt("rating"), rs.getLong("cnt"));
        }, productId);

        Map<String, Object> result = new HashMap<>();
        result.put("reviewCount", count);
        result.put("averageRating", BigDecimal.valueOf(avg).setScale(1, RoundingMode.HALF_UP).doubleValue());
        result.put("breakdown", breakdown);
        return result;
    }

    @Override
    public Long save(Review review) {
        String sql = "INSERT INTO product_reviews (product_id, order_id, order_number, user_mobile, " +
                "user_name, rating, title, comment, city, verified_purchase, status) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setLong(1, review.getProductId());
            ps.setObject(2, review.getOrderId());
            ps.setString(3, review.getOrderNumber());
            ps.setString(4, review.getUserMobile());
            ps.setString(5, review.getUserName());
            ps.setInt(6, review.getRating());
            ps.setString(7, review.getTitle());
            ps.setString(8, review.getComment());
            ps.setString(9, review.getCity());
            ps.setBoolean(10, review.getVerifiedPurchase() == null || review.getVerifiedPurchase());
            ps.setString(11, review.getStatus() != null ? review.getStatus() : "APPROVED");
            return ps;
        }, kh);
        Number key = kh.getKey();
        return key != null ? key.longValue() : null;
    }

    @Override
    public void updateProductRating(Long productId) {
        String sql = "UPDATE products p " +
                "JOIN (" +
                "    SELECT product_id, ROUND(AVG(rating), 1) as avg_rating, COUNT(*) as cnt " +
                "    FROM product_reviews " +
                "    WHERE product_id = ? AND status = 'APPROVED' " +
                "    GROUP BY product_id" +
                ") r ON p.id = r.product_id " +
                "SET p.rating = r.avg_rating, p.review_count = r.cnt " +
                "WHERE p.id = ?";
        int updated = jdbc.update(sql, productId, productId);
        if (updated == 0) {
            // Check if all reviews were deleted or no reviews exist
            jdbc.update("UPDATE products SET rating = 0, review_count = 0 WHERE id = ?", productId);
        }
    }

    @Override
    public List<Review> findByOrderNumber(String orderNumber) {
        String sql = "SELECT * FROM product_reviews WHERE order_number = ?";
        return jdbc.query(sql, ROW_MAPPER, orderNumber);
    }
}
