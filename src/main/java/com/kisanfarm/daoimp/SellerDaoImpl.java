package com.kisanfarm.daoimp;

import com.kisanfarm.dao.SellerDao;
import com.kisanfarm.model.Seller;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.sql.Timestamp;
import java.util.List;
import java.util.Optional;

@Repository
public class SellerDaoImpl implements SellerDao {

    private final JdbcTemplate jdbc;

    public SellerDaoImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static String getColSafe(ResultSet rs, String col) {
        try {
            return rs.getString(col);
        } catch (Exception e) {
            return null;
        }
    }

    private static Boolean getBoolSafe(ResultSet rs, String col) {
        try {
            return rs.getBoolean(col);
        } catch (Exception e) {
            return Boolean.FALSE;
        }
    }

    private static final RowMapper<Seller> ROW_MAPPER = (rs, n) -> {
        Seller s = new Seller();
        s.setId(rs.getLong("id"));
        s.setOwnerName(rs.getString("owner_name"));
        s.setUsername(rs.getString("username"));
        s.setPasswordHash(rs.getString("password_hash"));
        s.setEmail(rs.getString("email"));
        s.setPhone(rs.getString("phone"));
        s.setAltEmail(rs.getString("alt_email"));
        s.setBusinessName(rs.getString("business_name"));
        s.setBusinessAddress(rs.getString("business_address"));
        s.setPickupLocation(getColSafe(rs, "pickup_location"));
        s.setPickupAddress(getColSafe(rs, "pickup_address"));
        s.setPickupCity(getColSafe(rs, "pickup_city"));
        s.setPickupState(getColSafe(rs, "pickup_state"));
        s.setPickupPincode(getColSafe(rs, "pickup_pincode"));
        s.setPickupPhone(getColSafe(rs, "pickup_phone"));
        s.setShiprocketPickupRegistered(getBoolSafe(rs, "shiprocket_pickup_registered"));
        s.setShiprocketPickupError(getColSafe(rs, "shiprocket_pickup_error"));
        s.setAadhaarLast4(rs.getString("aadhaar_last4"));
        s.setAadhaarHash(rs.getString("aadhaar_hash"));
        s.setAadhaarDocUrl(rs.getString("aadhaar_doc_url"));
        s.setGstNumber(rs.getString("gst_number"));
        s.setGstDocUrl(rs.getString("gst_doc_url"));
        s.setLicenseNumber(rs.getString("license_number"));
        s.setLicenseDocUrl(rs.getString("license_doc_url"));
        s.setCatalogueDocUrl(getColSafe(rs, "catalogue_doc_url"));
        s.setPriceListDocUrl(getColSafe(rs, "price_list_doc_url"));
        s.setStatus(rs.getString("status"));
        s.setVerificationStatus(rs.getString("verification_status"));
        s.setRejectReason(rs.getString("reject_reason"));
        s.setCreatedAt(ts(rs.getTimestamp("created_at")));
        s.setUpdatedAt(ts(rs.getTimestamp("updated_at")));
        return s;
    };

    private static java.time.Instant ts(Timestamp t) { return t != null ? t.toInstant() : null; }

    @Override
    public Long save(Seller s) {
        String sql = "INSERT INTO sellers (owner_name, username, password_hash, email, phone, alt_email, " +
                "business_name, business_address, pickup_location, pickup_address, pickup_city, pickup_state, " +
                "pickup_pincode, pickup_phone, shiprocket_pickup_registered, shiprocket_pickup_error, " +
                "aadhaar_last4, aadhaar_hash, aadhaar_doc_url, gst_number, " +
                "gst_doc_url, license_number, license_doc_url, catalogue_doc_url, price_list_doc_url, " +
                "status, verification_status, reject_reason) " +
                "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)";
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, s.getOwnerName());
            ps.setString(2, s.getUsername());
            ps.setString(3, s.getPasswordHash());
            ps.setString(4, s.getEmail());
            ps.setString(5, s.getPhone());
            ps.setString(6, s.getAltEmail());
            ps.setString(7, s.getBusinessName());
            ps.setString(8, s.getBusinessAddress());
            ps.setString(9, s.getPickupLocation());
            ps.setString(10, s.getPickupAddress());
            ps.setString(11, s.getPickupCity());
            ps.setString(12, s.getPickupState());
            ps.setString(13, s.getPickupPincode());
            ps.setString(14, s.getPickupPhone());
            ps.setBoolean(15, Boolean.TRUE.equals(s.getShiprocketPickupRegistered()));
            ps.setString(16, s.getShiprocketPickupError());
            ps.setString(17, s.getAadhaarLast4());
            ps.setString(18, s.getAadhaarHash());
            ps.setString(19, s.getAadhaarDocUrl());
            ps.setString(20, s.getGstNumber());
            ps.setString(21, s.getGstDocUrl());
            ps.setString(22, s.getLicenseNumber());
            ps.setString(23, s.getLicenseDocUrl());
            ps.setString(24, s.getCatalogueDocUrl());
            ps.setString(25, s.getPriceListDocUrl());
            ps.setString(26, s.getStatus() != null ? s.getStatus() : "PENDING");
            ps.setString(27, s.getVerificationStatus() != null ? s.getVerificationStatus() : "UNVERIFIED");
            ps.setString(28, s.getRejectReason());
            return ps;
        }, kh);
        Number key = kh.getKey();
        return key != null ? key.longValue() : null;
    }

    @Override
    public Optional<Seller> findById(Long id) {
        return jdbc.query("SELECT * FROM sellers WHERE id = ?", ROW_MAPPER, id).stream().findFirst();
    }

    @Override
    public Optional<Seller> findByEmail(String email) {
        return jdbc.query("SELECT * FROM sellers WHERE email = ?", ROW_MAPPER, email).stream().findFirst();
    }

    @Override
    public Optional<Seller> findByUsername(String username) {
        return jdbc.query("SELECT * FROM sellers WHERE username = ?", ROW_MAPPER, username).stream().findFirst();
    }

    @Override
    public List<Seller> findAll() {
        return jdbc.query("SELECT * FROM sellers ORDER BY created_at DESC", ROW_MAPPER);
    }

    @Override
    public List<Seller> findByStatus(String status) {
        return jdbc.query("SELECT * FROM sellers WHERE status = ? ORDER BY created_at DESC", ROW_MAPPER, status);
    }

    @Override
    public List<AuditEntry> findAuditBySellerId(Long sellerId) {
        return jdbc.query(
                "SELECT id, seller_id, action, old_status, new_status, reason, performed_by, created_at " +
                        "FROM seller_audit WHERE seller_id = ? ORDER BY created_at DESC",
                (rs, rowNum) -> new AuditEntry(
                        rs.getLong("id"),
                        rs.getLong("seller_id"),
                        rs.getString("action"),
                        rs.getString("old_status"),
                        rs.getString("new_status"),
                        rs.getString("reason"),
                        rs.getString("performed_by"),
                        ts(rs.getTimestamp("created_at"))),
                sellerId);
    }

    @Override
    public int countByStatus(String status) {
        Integer c = jdbc.queryForObject("SELECT COUNT(*) FROM sellers WHERE status = ?", Integer.class, status);
        return c != null ? c : 0;
    }

    @Override
    public int updateStatus(Long id, String status, String verificationStatus, String rejectReason) {
        return jdbc.update(
                "UPDATE sellers SET status = ?, verification_status = COALESCE(?, verification_status), " +
                "reject_reason = ? WHERE id = ?",
                status, verificationStatus, rejectReason, id);
    }

    @Override
    public int updateDetails(Seller s) {
        return jdbc.update(
                "UPDATE sellers SET owner_name=?, phone=?, alt_email=?, business_name=?, business_address=?, " +
                "pickup_location=?, pickup_address=?, pickup_city=?, pickup_state=?, pickup_pincode=?, pickup_phone=?, " +
                "gst_number=?, license_number=?, verification_status=COALESCE(?, verification_status) WHERE id=?",
                s.getOwnerName(), s.getPhone(), s.getAltEmail(), s.getBusinessName(), s.getBusinessAddress(),
                s.getPickupLocation(), s.getPickupAddress(), s.getPickupCity(), s.getPickupState(),
                s.getPickupPincode(), s.getPickupPhone(),
                s.getGstNumber(), s.getLicenseNumber(), s.getVerificationStatus(), s.getId());
    }

    @Override
    public int updatePickupRegistration(Long id, String pickupLocation, boolean registered, String error) {
        String truncatedError = error != null && error.length() > 400 ? error.substring(0, 400) : error;
        return jdbc.update(
                "UPDATE sellers SET pickup_location = COALESCE(?, pickup_location), " +
                "shiprocket_pickup_registered = ?, shiprocket_pickup_error = ? WHERE id = ?",
                pickupLocation, registered, truncatedError, id);
    }

    @Override
    public void insertAudit(Long sellerId, String action, String oldStatus, String newStatus,
                            String reason, String performedBy) {
        jdbc.update("INSERT INTO seller_audit (seller_id, action, old_status, new_status, reason, performed_by) " +
                        "VALUES (?,?,?,?,?,?)",
                sellerId, action, oldStatus, newStatus, reason, performedBy);
    }
}
