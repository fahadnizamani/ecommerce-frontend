
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";

function Cart() {
    const navigate = useNavigate();

    const [cart, setCart] = useState(null);
    const [loading, setLoading] = useState(true);
    const [clearing, setClearing] = useState(false);
    const [error, setError] = useState("");

    const refreshCart = async () => {
        try {
            const res = await API.get("/api/cart");
            setCart(res.data || { items: [] });
        } catch (err) {
            console.error("Failed to fetch cart:", err);
            setError("Unable to load your cart. Please refresh the page.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refreshCart();
    }, []);

    const goToCheckout = () => {
        if (!cart?.items?.length) {
            return;
        }

        navigate("/checkout");
    };

    const handleClearCart = async () => {
        if (!cart?.items?.length || clearing) {
            return;
        }

        const confirmed = window.confirm(
            "Are you sure you want to remove all products from your cart?"
        );

        if (!confirmed) {
            return;
        }

        setClearing(true);
        setError("");

        try {
            await API.delete("/api/cart");
            window.dispatchEvent(new Event("cart-updated"));
            setCart({ items: [] });

        } catch (err) {
            console.error("Failed to clear cart:", err);
            setError(
                "Unable to clear your cart. Please try again."
            );
        } finally {
            setClearing(false);
        }
    };

    const items = cart?.items || [];

    if (loading) {
        return (
            <div className="page-shell">
                <div className="content-container empty-cart">
                    <p>Loading your cart...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="page-shell">
            <div className="content-container cart-container">

                <div className="section-header cart-header">
                    <div>
                        <p className="eyebrow">Your bag</p>
                        <h2>Shopping Cart</h2>
                    </div>

                    <span className="cart-count">
                        {items.length} items
                    </span>
                </div>

                {error && (
                    <div className="error-box">
                        {error}
                    </div>
                )}

                {items.length > 0 ? (
                    <div className="cart-box">

                        {items.map((item, index) => (
                            <div
                                className="cart-item"
                                key={`${item.productId}-${index}`}
                            >
                                <div className="cart-item-left">
                                    <div className="cart-item-icon">
                                        #{item.productId}
                                    </div>

                                    <div>
                                        <h3>Product {item.productId}</h3>
                                        <p>Quantity: {item.quantity}</p>
                                    </div>
                                </div>

                                <div className="cart-item-right">
                                    <span>Qty {item.quantity}</span>
                                </div>
                            </div>
                        ))}

                        <div className="cart-summary">
                            <div>
                                <span>Total Items</span>
                                <strong>
                                    {items.reduce(
                                        (sum, item) => sum + item.quantity,
                                        0
                                    )}
                                </strong>
                            </div>

                            <div className="cart-actions">
                                <button
                                    type="button"
                                    className="secondary-btn"
                                    onClick={handleClearCart}
                                    disabled={clearing}
                                >
                                    {clearing ? "Clearing..." : "Clear Cart"}
                                </button>

                                <button
                                    type="button"
                                    className="primary-btn"
                                    onClick={goToCheckout}
                                >
                                    Proceed to Checkout
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="empty-cart">
                        <h3>Your cart is empty</h3>
                        <p>Add products from the catalog to continue.</p>

                        <button
                            className="primary-btn"
                            onClick={() => navigate("/products")}
                        >
                            Continue Shopping
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

export default Cart;
