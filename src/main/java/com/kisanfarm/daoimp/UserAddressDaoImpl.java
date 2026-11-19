package com.kisanfarm.daoimp;

import com.kisanfarm.dao.UserAddressDao;
import com.kisanfarm.model.UserAddress;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.List;
import java.util.Optional;

@Repository
public class UserAddressDaoImpl implements UserAddressDao {

    private final JdbcTemplate jdbc;

    public UserAddressDaoImpl(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static final RowMapper<UserAddress> ROW_MAPPER = (rs, n) -> new UserAddress(
            rs.getLong("id"),
            rs.getString("user_mobile"),
            rs.getString("name"),
            rs.getString("mobile"),
            rs.getString("line1"),
            rs.getString("line2"),
            rs.getString("city"),
            rs.getString("state"),
            rs.getString("pincode"),
            rs.getString("address_type"),
            rs.getBoolean("is_default"),
            rs.getTimestamp("created_at") != null ? rs.getTimestamp("created_at").toInstant() : null,
            rs.getTimestamp("updated_at") != null ? rs.getTimestamp("updated_at").toInstant() : null
    );

    @Override
    public List<UserAddress> findByUserMobile(String userMobile) {
        return jdbc.query(
                "SELECT * FROM user_addresses WHERE user_mobile = ? ORDER BY is_default DESC, updated_at DESC",
                ROW_MAPPER,
                userMobile
        );
    }

    @Override
    public Optional<UserAddress> findById(Long id) {
        List<UserAddress> list = jdbc.query("SELECT * FROM user_addresses WHERE id = ?", ROW_MAPPER, id);
        return list.stream().findFirst();
    }

    @Override
    public Long save(UserAddress a) {
        String sql = "INSERT INTO user_addresses (user_mobile, name, mobile, line1, line2, city, state, pincode, address_type, is_default) " +
                     "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
            ps.setString(1, a.getUserMobile());
            ps.setString(2, a.getName());
            ps.setString(3, a.getMobile());
            ps.setString(4, a.getLine1());
            ps.setString(5, a.getLine2());
            ps.setString(6, a.getCity());
            ps.setString(7, a.getState());
            ps.setString(8, a.getPincode());
            ps.setString(9, a.getAddressType() != null ? a.getAddressType() : "HOME");
            ps.setBoolean(10, a.isDefault());
            return ps;
        }, kh);
        Number key = kh.getKey();
        return key != null ? key.longValue() : null;
    }

    @Override
    public void update(UserAddress a) {
        String sql = "UPDATE user_addresses SET name = ?, mobile = ?, line1 = ?, line2 = ?, city = ?, state = ?, pincode = ?, address_type = ?, is_default = ? " +
                     "WHERE id = ? AND user_mobile = ?";
        jdbc.update(sql,
                a.getName(),
                a.getMobile(),
                a.getLine1(),
                a.getLine2(),
                a.getCity(),
                a.getState(),
                a.getPincode(),
                a.getAddressType() != null ? a.getAddressType() : "HOME",
                a.isDefault(),
                a.getId(),
                a.getUserMobile()
        );
    }

    @Override
    public void delete(Long id, String userMobile) {
        jdbc.update("DELETE FROM user_addresses WHERE id = ? AND user_mobile = ?", id, userMobile);
    }

    @Override
    public void setDefault(Long id, String userMobile) {
        clearDefaults(userMobile);
        jdbc.update("UPDATE user_addresses SET is_default = 1 WHERE id = ? AND user_mobile = ?", id, userMobile);
    }

    @Override
    public void clearDefaults(String userMobile) {
        jdbc.update("UPDATE user_addresses SET is_default = 0 WHERE user_mobile = ?", userMobile);
    }

    @Override
    public int countByUserMobile(String userMobile) {
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM user_addresses WHERE user_mobile = ?",
                Integer.class,
                userMobile
        );
        return count != null ? count : 0;
    }
}
