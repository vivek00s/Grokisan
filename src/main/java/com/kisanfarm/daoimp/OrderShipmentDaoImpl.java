package com.kisanfarm.daoimp;

import com.kisanfarm.dao.OrderShipmentDao;
import com.kisanfarm.model.OrderShipment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.PreparedStatement;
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

    @Override
    public Long save(OrderShipment s) {
        String sql = "INSERT INTO order_shipments (" +
                "order_id, package_number, seller_id, pickup_pincode, pickup_location, " +
                "shiprocket_order_id, shipment_id, awb_code, courier_name, delivery_status, " +
                "estimated_delivery_date, tracking_url, label_url, last_location, last_activity, " +
                "last_event_at, dispatch_error) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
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
            ps.setString(14, truncate(s.getLastLocation(), 200));
            ps.setString(15, truncate(s.getLastActivity(), 400));
            ps.setString(16, truncate(s.getLastEventAt(), 60));
            ps.setString(17, truncate(s.getDispatchError(), 400));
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
    public Optional<OrderShipment> findById(Long id) {
        List<OrderShipment> list = jdbc.query("SELECT * FROM order_shipments WHERE id = ?", MAPPER, id);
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
