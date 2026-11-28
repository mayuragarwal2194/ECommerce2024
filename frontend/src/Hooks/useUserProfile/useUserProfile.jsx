import { useState, useEffect } from 'react';
import Cookies from 'js-cookie';
import { API_URL } from '../../services/api';

const useUserProfile = () => {
  const [userProfile, setUserProfile] = useState({
    name: 'Customer Name',
    email: 'customer@example.com',
    profilePicture: 'images/default-profile.png',
  });
  const [defaultAddress, setDefaultAddress] = useState(null);

  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        const token = Cookies.get('authToken');
        if (!token) return;

        // Fetch user profile
        const profileResponse = await fetch(`${API_URL}/api/v1/user/profile`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!profileResponse.ok) throw new Error('Failed to fetch user profile');

        const profileData = await profileResponse.json();
        setUserProfile({
          name: profileData.username || 'User Name',
          email: profileData.email || 'User Email',
          profilePicture: profileData.profilePicture || 'images/default-profile.png',
        });

        // Fetch default address if available
        if (profileData.defaultAddress) {
          const addressResponse = await fetch(`${API_URL}/api/v1/delivery-info/${profileData.defaultAddress}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!addressResponse.ok) throw new Error('Failed to fetch default address');
          const addressData = await addressResponse.json();
          setDefaultAddress(addressData);
        } else {
          console.warn('No default address found for the user');
        }
      } catch (error) {
        console.error('Error fetching profile or address:', error);
      }
    };

    fetchUserProfile();
  }, []);

  return { userProfile, defaultAddress };
};

export default useUserProfile;