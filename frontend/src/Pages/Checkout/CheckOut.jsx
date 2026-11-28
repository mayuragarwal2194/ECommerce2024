import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../Context/cartContext';
import OrderSummary from './OrderSummary/OrderSummary';
import useUserProfile from '../../Hooks/useUserProfile/useUserProfile';
import usePayment from '../../Hooks/usePayment/usePayment';
import './Checkout.css';
import SavedAddress from '../../Components/Profile/SavedAddress/SavedAddress';

const CheckOut = () => {
  const navigate = useNavigate();
  const { cart, getTotalPrice, updateCart } = useCart();
  const [finalTotal, setFinalTotal] = useState(cart?.finalTotal || getTotalPrice);
  const { userProfile, defaultAddress } = useUserProfile();
  const { handleCheckout, isLoading } = usePayment(userProfile);
  const [showSavedAddress, setShowSavedAddress] = useState(false);

  const handleUseDifferentAddress = () => {
    setShowSavedAddress((prev) => !prev);
  };

  return (
    <div className="checkout-page container section-padding">
      <div className="d-flex gap-5">
        <div className="checkout-left border-end pe-5">
          <div className="mb-3">
            <h6>Account</h6>
            <p className="mb-0 user-profile-email">{userProfile.email}</p>
          </div>
          <div className="mb-3">
            <h6>Ship To</h6>
            {defaultAddress ? (
              <div className="default-address">
                <div>
                  {defaultAddress.fullName}, {defaultAddress.addressLine1}, {defaultAddress.addressLine2}
                </div>
                <p>
                  {defaultAddress.townCity}, {defaultAddress.state} {defaultAddress.pinCode},{' '}
                  {defaultAddress.country}
                </p>
                <p>Contact: {defaultAddress.mobileNumber}</p>
              </div>
            ) : (
              <p>No default address found. Please add one.</p>
            )}
            <div
              className="border-bottom mb-3 pb-3 cursor-pointer user-select-none"
              onClick={handleUseDifferentAddress}
            >
              + Use a Different Address
            </div>
            <div className={`saved-address-container ${showSavedAddress ? 'slide-in' : ''}`}>
              <SavedAddress />
            </div>

          </div>
          <div className="mb-3">
            <h5 className="fw-bold">Payment</h5>
            <p>All transactions are secure and encrypted.</p>
            <div className="paymentmode-card d-flex flex-column align-items-center gap-4 w-90 border rounded">
              <div className="paymentmode-card-top d-flex align-items-center justify-content-between w-100 px-3 py-3 border">
                <small>Razorpay Secure (UPI, Cards, Wallets, NetBanking)</small>
                <div className="payment-mode-images d-flex gap-2">
                  <img src="/images/payments/upi.svg" alt="UPI" />
                  <img src="/images/payments/visa.svg" alt="Visa" />
                  <img src="/images/payments/mastercard.svg" alt="Mastercard" />
                  <img src="/images/payments/netbanking.svg" alt="Netbanking" />
                  <small className="border rounded d-flex align-items-center justify-content-center">+6</small>
                </div>
              </div>
              <p className="w-50 text-center">
                After clicking “Pay now”, you will be redirected to Razorpay Secure (UPI, Cards, Wallets, NetBanking) to
                complete your purchase securely.
              </p>
            </div>
          </div>
          <button
            className="ff-btn ff-btn-fill-dark discover-btn text-uppercase text-decoration-none d-block w-100 m-auto xs-small-fonts"
            onClick={() => handleCheckout(finalTotal)}
            disabled={isLoading}
          >
            {isLoading ? 'Processing...' : 'Pay Now'}
          </button>
        </div>
        <div className="checkout-right">
          <OrderSummary
            cart={cart}
            getTotalPrice={getTotalPrice}
            updateCart={updateCart}
            finalTotal={finalTotal}
            setFinalTotal={setFinalTotal}
          />
        </div>
      </div>
    </div>
  );
};

export default CheckOut;