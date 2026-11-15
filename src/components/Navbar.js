
import React, { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import API from "../services/api";

function Navbar() {
    const navigate = useNavigate();
    const location = useLocation();
    const [cartCount, setCartCount] = useState(0);

    const refreshCartCount = useCallback(async () => {
        if (!localStorage.getItem("token")) {
            setCartCount(0);
            return;
        }

        try {
            const response = await API.get("/api/cart");
            const items = response.data?.items || [];

            const totalQuantity = items.reduce(
                (total, item) => total + Number(item.quantity || 0),
                0
            );

            setCartCount(totalQuantity);
        } catch (error) {
            console.error("Unable to refresh cart count:", error);
        }
    }, []);

    useEffect(() => {
        refreshCartCount();

        const handleCartUpdated = () => refreshCartCount();

        window.addEventListener("cart-updated", handleCartUpdated);

        return () => {
            window.removeEventListener("cart-updated", handleCartUpdated);
        };
    }, [refreshCartCount]);

    // Refresh when navigating between pages.
    useEffect(() => {
        refreshCartCount();
    }, [location.pathname, refreshCartCount]);

    const logout = () => {
        localStorage.removeItem("token");
        setCartCount(0);
        navigate("/");
    };

    return (
        <nav className="top-nav">
            <div className="nav-inner">
                <div className="nav-brand">
                    <span className="nav-badge">E</span>
                    <Link to="/products">ShopEase</Link>
                </div>

                <div className="nav-links">
                    <Link to="/products">Products</Link>

                    <Link to="/cart" className="cart-link">
                        Cart
                        <span className="cart-badge">{cartCount}</span>
                    </Link>
                </div>

                <button className="logout-btn" onClick={logout}>
                    Logout
                </button>
            </div>
        </nav>
    );
}

export default Navbar;
