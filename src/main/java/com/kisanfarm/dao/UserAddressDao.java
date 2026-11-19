package com.kisanfarm.dao;

import com.kisanfarm.model.UserAddress;

import java.util.List;
import java.util.Optional;

public interface UserAddressDao {
    List<UserAddress> findByUserMobile(String userMobile);
    Optional<UserAddress> findById(Long id);
    Long save(UserAddress address);
    void update(UserAddress address);
    void delete(Long id, String userMobile);
    void setDefault(Long id, String userMobile);
    void clearDefaults(String userMobile);
    int countByUserMobile(String userMobile);
}
