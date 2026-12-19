package com.kisanfarm.daoimp;

import com.kisanfarm.dao.OrderShipmentDao;
import com.kisanfarm.model.OrderShipment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class OrderShipmentDaoImpl implements OrderShipmentDao {

    private final JdbcTemplate jdbc;

    public OrderShipmentDaoImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final RowMapper<OrderShipment> MAPPER = (rs, n) -> {
        OrderShipment s = new OrderShipment();
        s.setId(rs.getLong("id"));
        s.setOrderId(rs.getLong("order_id"));
        s.setPackageNumber(rs.getString("package_number"));
        s.setSellerId(rs.getObject("seller_id", Long.class));
        s.setPickupPincode(rs.getString("pickup_pincode"));
        s.setPickupLocation(rs.getString("pickup_location"));
        s.setShiprocketOrderId(rs.getObject("shiprocket_order_id", Long.class));
        s.setShipmentId(rs.getObject("shipment_id", Long.class));
        s.setAwbCode(rs.getString("awb_code"));
        s.setCourierName(rs.getString("courier_name"));
        s.setDeliveryStatus(rs.getString("delivery_status"));
        s.setEstimatedDeliveryDate(rs.getString("estimated_delivery_date"));
        s.setTrackingUrl(rs.getString("tracking_url"));
        s.setLabelUrl(rs.getString("label_url"));
        s.setManifestUrl(getStringSafe(rs, "manifest_url"));
        s.setInvoiceUrl(getStringSafe(rs, "invoice_url"));
        s.setPickupScheduledAt(getStringSafe(rs, "pickup_scheduled_at"));
        s.setWeightKg(getBigDecimalSafe(rs, "weight_kg"));
        s.setLengthCm(getBigDecimalSafe(rs, "length_cm"));
        s.setBreadthCm(getBigDecimalSafe(rs, "breadth_cm"));
        s.setHeightCm(getBigDecimalSafe(rs, "height_cm"));
        s.setCancelledAt(toInstant(getTimestampSafe(rs, "cancelled_at")));
        s.setCancelReason(getStringSafe(rs, "cancel_reason"));
        s.setLastLocation(rs.getString("last_location"));
        s.setLastActivity(rs.getString("last_activity"));
        s.setLastEventAt(rs.getString("last_event_at"));
        s.setDispatchError(rs.getString("dispatch_error"));
        s.setCreatedAt(toInstant(rs.getTimestamp("created_at")));
        s.setUpdatedAt(toInstant(rs.getTimestamp("updated_at")));
        return s;
    };

    private static Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }

    private static String getStringSafe(ResultSet rs, String col) {
        try { return rs.getString(col); } catch (Exception e) { return null; }
    }

    private static BigDecimal getBigDecimalSafe(ResultSet rs, String col) {
        try { return rs.getBigDecimal(col); } catch (Exception e) { return null; }
    }

    private static Timestamp getTimestampSafe(ResultSet rs, String col) {
        try { return rs.getTimestamp(col); } catch (Exception e) { return null; }
    }

    @Override
    public Long save(OrderShipment s) {
        String sql = "INSERT INTO order_shipments (" +
                "order_id, package_number, seller_id, pickup_pincode, pickup_location, " +
                "shiprocket_order_id, shipment_id, awb_code, courier_name, delivery_status, " +
                "estimated_delivery_date, tracking_url, label_url, manifest_url, invoice_url, " +
                "pickup_scheduled_at, weight_kg, length_cm, breadth_cm, height_cm, " +
                "last_location, last_activity, last_event_at, dispatch_error) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setLong(1, s.getOrderId());
            ps.setString(2, s.getPackageNumber());
            setNullableLong(ps, 3, s.getSellerId());
            ps.setString(4, s.getPickupPincode());
            ps.setString(5, s.getPickupLocation());
            setNullableLong(ps, 6, s.getShiprocketOrderId());
            setNullableLong(ps, 7, s.getShipmentId());
            ps.setString(8, truncate(s.getAwbCode(), 80));
            ps.setString(9, truncate(s.getCourierName(), 120));
            ps.setString(10, truncate(s.getDeliveryStatus() != null ? s.getDeliveryStatus() : "CONFIRMED", 30));
            ps.setString(11, truncate(s.getEstimatedDeliveryDate(), 60));
            ps.setString(12, truncate(s.getTrackingUrl(), 500));
            ps.setString(13, truncate(s.getLabelUrl(), 500));
            ps.setString(14, truncate(s.getManifestUrl(), 500));
            ps.setString(15, truncate(s.getInvoiceUrl(), 500));
            ps.setString(16, truncate(s.getPickupScheduledAt(), 60));
            ps.setBigDecimal(17, s.getWeightKg());
            ps.setBigDecimal(18, s.getLengthCm());
            ps.setBigDecimal(19, s.getBreadthCm());
            ps.setBigDecimal(20, s.getHeightCm());
            ps.setString(21, truncate(s.getLastLocation(), 200));
            ps.setString(22, truncate(s.getLastActivity(), 400));
            ps.setString(23, truncate(s.getLastEventAt(), 60));
            ps.setString(24, truncate(s.getDispatchError(), 400));
            return ps;
        }, kh);
        Number key = kh.getKey();
        return key != null ? key.longValue() : null;
    }

    @Override
    public List<OrderShipment> findByOrderId(Long orderId) {
        return jdbc.query("SELECT * FROM order_shipments WHERE order_id = ? ORDER BY id", MAPPER, orderId);
    }

    @Override
    public List<OrderShipment> findBySellerId(Long sellerId) {
        return jdbc.query("SELECT * FROM order_shipments WHERE seller_id = ? ORDER BY id DESC", MAPPER, sellerId);
    }

    @Override
    public List<OrderShipment> findAll() {
        return jdbc.query("SELECT * FROM order_shipments ORDER BY id DESC", MAPPER);
    }

    @Override
    public Optional<OrderShipment> findById(Long id) {
        List<OrderShipment> list = jdbc.query("SELECT * FROM order_shipments WHERE id = ?", MAPPER, id);
        return list.stream().findFirst();
    }

    @Override
    public Optional<OrderShipment> findByPackageNumber(String packageNumber) {
        List<OrderShipment> list = jdbc.query(
                "SELECT * FROM order_shipments WHERE package_number = ?", MAPPER, packageNumber);
        return list.stream().findFirst();
    }

    @Override
    public Optional<OrderShipment> findByAwbCode(String awbCode) {
        List<OrderShipment> list = jdbc.query(
                "SELECT * FROM order_shipments WHERE awb_code = ? ORDER BY id DESC", MAPPER, awbCode);
        return list.stream().findFirst();
    }

    @Override
    public Optional<OrderShipment> findByShiprocketOrderId(Long shiprocketOrderId) {
        List<OrderShipment> list = jdbc.query(
                "SELECT * FROM order_shipments WHERE shiprocket_order_id = ? ORDER BY id DESC",
                MAPPER, shiprocketOrderId);
        return list.stream().findFirst();
    }

    @Override
    public int updateDispatchResult(
            Long id,
            Long shiprocketOrderId,
            Long shipmentId,
            String awbCode,
            String courierName,
            String deliveryStatus,
            String trackingUrl,
            String estimatedDeliveryDate,
            String dispatchError) {
        return jdbc.update(
                "UPDATE order_shipments SET shiprocket_order_id = ?, shipment_id = ?, awb_code = ?, " +
                        "courier_name = ?, delivery_status = ?, tracking_url = ?, " +
                        "estimated_delivery_date = COALESCE(?, estimated_delivery_date), dispatch_error = ? " +
                        "WHERE id = ?",
                shiprocketOrderId, shipmentId, truncate(awbCode, 80), truncate(courierName, 120),
                truncate(deliveryStatus, 30), truncate(trackingUrl, 500),
                truncate(estimatedDeliveryDate, 60), truncate(dispatchError, 400), id);
    }

    @Override
    public int updateTrackingSnapshot(
            Long id,
            String deliveryStatus,
            String lastLocation,
            String lastActivity,
            String lastEventAt,
            String trackingUrl,
            String estimatedDeliveryDate) {
        return jdbc.update(
                "UPDATE order_shipments SET delivery_status = COALESCE(?, delivery_status), " +
                        "last_location = COALESCE(?, last_location), " +
                        "last_activity = COALESCE(?, last_activity), " +
                        "last_event_at = COALESCE(?, last_event_at), " +
                        "tracking_url = COALESCE(?, tracking_url), " +
                        "estimated_delivery_date = COALESCE(?, estimated_delivery_date) " +
                        "WHERE id = ?",
                truncate(deliveryStatus, 30), truncate(lastLocation, 200), truncate(lastActivity, 400),
                truncate(lastEventAt, 60), truncate(trackingUrl, 500), truncate(estimatedDeliveryDate, 60), id);
    }

    @Override
    public int updateLabelUrl(Long id, String labelUrl) {
        return jdbc.update("UPDATE order_shipments SET label_url = ? WHERE id = ?", truncate(labelUrl, 500), id);
    }

    @Override
    public int updateManifestUrl(Long id, String manifestUrl) {
        return jdbc.update("UPDATE order_shipments SET manifest_url = ? WHERE id = ?", truncate(manifestUrl, 500), id);
    }

    @Override
    public int updateInvoiceUrl(Long id, String invoiceUrl) {
        return jdbc.update("UPDATE order_shipments SET invoice_url = ? WHERE id = ?", truncate(invoiceUrl, 500), id);
    }

    @Override
    public int updatePickupScheduled(Long id, String pickupScheduledAt, String deliveryStatus) {
        return jdbc.update(
                "UPDATE order_shipments SET pickup_scheduled_at = ?, delivery_status = COALESCE(?, delivery_status) WHERE id = ?",
                truncate(pickupScheduledAt, 60), truncate(deliveryStatus, 30), id);
    }

    @Override
    public int markCancelled(Long id, String reason) {
        return jdbc.update(
                "UPDATE order_shipments SET delivery_status = 'CANCELLED', cancelled_at = CURRENT_TIMESTAMP, " +
                        "cancel_reason = ?, last_activity = ? WHERE id = ?",
                truncate(reason, 300),
                truncate(reason != null && !reason.isBlank() ? "Shipment cancelled: " + reason : "Shipment cancelled", 400),
                id);
    }

    @Override
    public void recordEvent(Long shipmentId, String status, String activity, String location, String eventAt, String source) {
        if (shipmentId == null || activity == null || activity.isBlank()) return;
        jdbc.update(
                "INSERT INTO shipment_events (shipment_id, status, activity, location, event_at, source) VALUES (?, ?, ?, ?, ?, ?)",
                shipmentId,
                truncate(status != null ? status : "CONFIRMED", 30),
                truncate(activity, 400),
                truncate(location, 200),
                truncate(eventAt, 60),
                truncate(source != null ? source : "SYSTEM", 30)
        );
    }

    @Override
    public List<ShipmentEvent> findEventsByShipmentId(Long shipmentId) {
        return jdbc.query(
                "SELECT id, shipment_id, status, activity, location, event_at, source, created_at " +
                        "FROM shipment_events WHERE shipment_id = ? ORDER BY id DESC",
                (rs, n) -> new ShipmentEvent(
                        rs.getLong("id"),
                        rs.getLong("shipment_id"),
                        rs.getString("status"),
                        rs.getString("activity"),
                        rs.getString("location"),
                        rs.getString("event_at"),
                        rs.getString("source"),
                        toInstant(rs.getTimestamp("created_at"))),
                shipmentId
        );
    }

    @Override
    public void linkOrderItemToShipment(Long orderItemId, Long shipmentId, Long sellerId) {
        jdbc.update("UPDATE order_items SET shipment_id = ?, seller_id = ? WHERE id = ?",
                shipmentId, sellerId, orderItemId);
    }

    @Override
    public Map<Long, Long> findItemShipmentLinks(Long orderId) {
        Map<Long, Long> links = new HashMap<>();
        jdbc.query("SELECT id, shipment_id FROM order_items WHERE order_id = ?", rs -> {
            Long itemId = rs.getLong("id");
            Long shipmentId = rs.getObject("shipment_id", Long.class);
            if (shipmentId != null) {
                links.put(itemId, shipmentId);
            }
        }, orderId);
        return links;
    }

    private static void setNullableLong(PreparedStatement ps, int index, Long value) throws java.sql.SQLException {
        if (value == null) {
            ps.setNull(index, Types.BIGINT);
        } else {
            ps.setLong(index, value);
        }
    }

    private static String truncate(String value, int maxLen) {
        if (value == null || value.length() <= maxLen) return value;
        return value.substring(0, maxLen);
    }
}
