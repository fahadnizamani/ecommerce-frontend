
import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import API from "../services/api";

function OrderConfirmation() {
    const location = useLocation();

    const orderId = location.state?.orderId;
    const amount = location.state?.amount;
    const [cartCleared, setCartCleared] = useState(
        location.state?.cartCleared !== false
    );
    const [clearing, setClearing] = useState(false);
    const [clearError, setClearError] = useState("");

    const handleClearCart = async () => {
        setClearing(true);
        setClearError("");

        try {
            await API.delete("/api/cart");
            setCartCleared(true);
        } catch (error) {
            setClearError(
                "We could not clear your cart automatically. Please visit your cart and try again."
            );
        } finally {
            setClearing(false);
        }
    };

    if (!orderId) {
        return (
            <div className="page-shell">
                <div className="content-container checkout-empty">
                    <h2>Order confirmation</h2>
                    <p>
                        Your order details are not available on this page.
                    </p>
                    <Link to="/products" className="primary-btn">
                        Continue Shopping
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="page-shell">
            <div className="content-container checkout-empty">

                <div style={{ fontSize: "56px", marginBottom: "12px" }}>
                    ✓
                </div>

                <p className="eyebrow">Order confirmed</p>

                <h2>Thank you for your order!</h2>

                <p>
                    Your order has been placed successfully.
                    We appreciate your purchase.
                </p>

                <div
                    className="cart-box"
                    style={{
                        padding: "24px",
                        marginTop: "28px",
                        marginBottom: "24px",
                        textAlign: "left",
                    }}
                >
                    <h3>Order Details</h3>

                    <div className="checkout-total-row">
                        <span>Order Number</span>
                        <strong>#{orderId}</strong>
                    </div>

                    {amount !== undefined && amount !== null && (
                        <div className="checkout-total-row">
                            <span>Order Total</span>
                            <strong>
                                ${Number(amount).toFixed(2)} CAD
                            </strong>
                        </div>
                    )}
                </div>

                {!cartCleared && (
                    <div className="error-box">
                        <p>
                            Your order was successful, but we could not
                            automatically clear your shopping cart.
                        </p>

                        {clearError && <p>{clearError}</p>}

                        <button
                            className="secondary-btn"
                            onClick={handleClearCart}
                            disabled={clearing}
                        >
                            {clearing ? "Clearing..." : "Clear My Cart"}
                        </button>
                    </div>
                )}

                {cartCleared && (
                    <p className="secure-note">
                        Your shopping cart has been cleared.
                    </p>
                )}

                <Link
                    to="/products"
                    className="primary-btn"
                    style={{
                        display: "inline-block",
                        textDecoration: "none",
                        marginTop: "16px",
                    }}
                >
                    Continue Shopping
                </Link>
            </div>
        </div>
    );
}

export default OrderConfirmation;
