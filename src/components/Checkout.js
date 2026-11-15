
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as braintree from "braintree-web";
import API from "../services/api";

function Checkout() {
    const navigate = useNavigate();

    const [cart, setCart] = useState({ items: [] });
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [initError, setInitError] = useState("");
    const [tokenizationError, setTokenizationError] = useState("");
    const [statusMessage, setStatusMessage] = useState("");
    const [processing, setProcessing] = useState(false);
    const [isHostedFieldsReady, setIsHostedFieldsReady] = useState(false);
    const [paymentId, setPaymentId] = useState(null);
    const [orderId, setOrderId] = useState(null);
    const [idempotencyKey, setIdempotencyKey] = useState(null);
    const [checkoutComplete, setCheckoutComplete] = useState(false);

    const hostedFieldsRef = useRef(null);

    const teardownHostedFields = async (instance = hostedFieldsRef.current) => {
        if (!instance) {
            return;
        }

        hostedFieldsRef.current = null;
        setIsHostedFieldsReady(false);

        try {
            await instance.teardown();
        } catch (error) {
            // Ignore teardown errors during unmount.
        }
    };

    useEffect(() => {
        let isCancelled = false;

        const loadCheckoutData = async () => {
            try {
                const [cartResponse, productsResponse] = await Promise.all([
                    API.get("/api/cart"),
                    API.get("/api/products"),
                ]);

                if (!isCancelled) {
                    setCart(cartResponse.data || { items: [] });
                    setProducts(productsResponse.data || []);
                }
            } catch (error) {
                if (!isCancelled) {
                    setInitError(
                        "Unable to load your cart. Please refresh and try again."
                    );
                }
            } finally {
                if (!isCancelled) {
                    setLoading(false);
                }
            }
        };

        loadCheckoutData();

        return () => {
            isCancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!cart?.items?.length) {
            setIsHostedFieldsReady(false);
            return undefined;
        }

        let isCancelled = false;

        const initializeHostedFields = async () => {
            setIsHostedFieldsReady(false);
            setInitError("");
            setTokenizationError("");
            setStatusMessage("");

            try {
                const clientTokenResponse = await API.post(
                    "/api/payments/client-token"
                );

                const clientToken = clientTokenResponse?.data?.clientToken;

                if (!clientToken) {
                    throw new Error("Client token unavailable.");
                }

                const client = await braintree.client.create({
                    authorization: clientToken,
                });

                if (isCancelled) {
                    if (client?.teardown) {
                        await client.teardown().catch(() => {});
                    }
                    return;
                }

                const hostedFields = await braintree.hostedFields.create({
                    client,
                    styles: {
                        input: {
                            "font-size": "16px",
                            "font-family": "inherit",
                            color: "#111827",
                            padding: "12px 14px",
                            "background-color": "#fff",
                            "border-radius": "10px",
                        },
                        ":focus": {
                            color: "#111827",
                        },
                        ".valid": {
                            color: "#065f46",
                        },
                        ".invalid": {
                            color: "#b91c1c",
                        },
                    },
                    fields: {
                        number: {
                            selector: "#card-number",
                            placeholder: "4111 1111 1111 1111",
                        },
                        expirationDate: {
                            selector: "#expiration-date",
                            placeholder: "MM/YY",
                        },
                        cvv: {
                            selector: "#cvv",
                            placeholder: "123",
                        },
                    },
                });

                if (isCancelled) {
                    await teardownHostedFields(hostedFields);
                    return;
                }

                hostedFieldsRef.current = hostedFields;
                setIsHostedFieldsReady(true);

            } catch (error) {
                if (!isCancelled) {
                    setIsHostedFieldsReady(false);
                    setInitError(
                        "Secure card fields could not be loaded. Please refresh and try again."
                    );
                }
            }
        };

        initializeHostedFields();

        return () => {
            isCancelled = true;
            setIsHostedFieldsReady(false);

            if (hostedFieldsRef.current) {
                teardownHostedFields(hostedFieldsRef.current);
            }
        };
    }, [cart?.items?.length]);

    const generateIdempotencyKey = () => {
        if (typeof crypto !== "undefined" && crypto.randomUUID) {
            return crypto.randomUUID();
        }

        return `checkout-${Date.now()}-${Math.random()
            .toString(16)
            .slice(2)}`;
    };

    const createOrderFromCart = async () => {
        if (!cart?.items?.length) {
            throw new Error("Cart is empty.");
        }

        if (orderId) {
            return orderId;
        }

        const orderPayload = {
            items: cart.items.map((item) => ({
                productId: item.productId,
                quantity: item.quantity,
            })),
        };

        setStatusMessage("Creating your order...");

        const orderResponse = await API.post(
            "/api/orders",
            orderPayload
        );

        const createdOrderId = orderResponse?.data?.id;

        if (!createdOrderId) {
            throw new Error("Order could not be created.");
        }

        setOrderId(createdOrderId);

        return createdOrderId;
    };

    const createOrReusePaymentAttempt = async (resolvedOrderId) => {
        if (paymentId && idempotencyKey) {
            return { paymentId, idempotencyKey };
        }

        const generatedKey = generateIdempotencyKey();

        setIdempotencyKey(generatedKey);

        const paymentAttemptResponse = await API.post(
            "/api/payments",
            {
                orderId: resolvedOrderId,
                idempotencyKey: generatedKey,
            }
        );

        const createdPaymentId = paymentAttemptResponse?.data?.id;

        if (!createdPaymentId) {
            throw new Error("Payment attempt could not be initialized.");
        }

        setPaymentId(createdPaymentId);

        return {
            paymentId: createdPaymentId,
            idempotencyKey: generatedKey,
        };
    };

    const handlePlaceOrder = async () => {
        if (processing || checkoutComplete) {
            return;
        }

        if (!hostedFieldsRef.current || !isHostedFieldsReady) {
            setTokenizationError(
                "Card details are not ready yet. Please wait a moment and try again."
            );
            return;
        }

        setProcessing(true);
        setTokenizationError("");
        setStatusMessage("");

        try {
            const resolvedOrderId = await createOrderFromCart();

            const { paymentId: createdPaymentId } =
                await createOrReusePaymentAttempt(resolvedOrderId);

            setStatusMessage("Creating a secure payment session...");

            let nonce;

            try {
                const tokenizationResult =
                    await hostedFieldsRef.current.tokenize();

                nonce = tokenizationResult?.nonce;

                if (!nonce || nonce.trim() === "") {
                    throw new Error("Card tokenization failed.");
                }

            } catch (tokenizationException) {
                setStatusMessage("");
                setTokenizationError(
                    tokenizationException?.message ||
                    "Unable to validate card details. Please check your card information and try again."
                );
                return;
            }

            setStatusMessage("Submitting payment...");

            const processResponse = await API.post(
                `/api/payments/${createdPaymentId}/process`,
                {
                    paymentMethodNonce: nonce,
                }
            );

            const result = processResponse?.data;

            if (result?.status === "SUCCESS") {
                // Payment is confirmed. Never submit it again.
                setCheckoutComplete(true);

                let cartCleared = true;

                try {
                    // The backend identifies the current user from JWT.
                    await API.delete("/api/cart");
                    window.dispatchEvent(new Event("cart-updated"));
                } catch (clearError) {
                    console.error(
                        "Payment succeeded, but cart clearing failed:",
                        clearError
                    );
                    cartCleared = false;
                }

                // Navigate even if cart clearing failed.
                // Do not ask the customer to submit payment again.
                navigate("/order-confirmation", {
                    replace: true,
                    state: {
                        orderId: resolvedOrderId,
                        amount: subtotal,
                        cartCleared,
                    },
                });

                return;
            }

            if (result?.status === "FAILED") {
                setStatusMessage(
                    "Your payment could not be completed. Please check your card details or try another payment method."
                );
                return;
            }

            setStatusMessage(
                "Payment outcome is being verified. Please do not submit another payment until the result is confirmed."
            );

        } catch (error) {
            const message =
                error?.response?.data?.message ||
                error?.message ||
                "Payment could not be processed. Please try again.";

            const isAmbiguous =
                error?.response?.status === 503 ||
                error?.code === "ERR_NETWORK";

            if (
                isAmbiguous ||
                message.toLowerCase().includes("verify") ||
                message.toLowerCase().includes("another payment yet")
            ) {
                setStatusMessage(
                    "Payment outcome is being verified. Please do not submit another payment until the result is confirmed."
                );

                setTokenizationError("");
                return;
            }

            setTokenizationError(message);

        } finally {
            setProcessing(false);
        }
    };

    const items = cart?.items || [];

    const productMap = products.reduce((map, product) => {
        map[product.id] = product;
        return map;
    }, {});

    const subtotal = items.reduce((sum, item) => {
        const product = productMap[item.productId];
        const unitPrice = Number(product?.price || 0);

        return sum + unitPrice * item.quantity;
    }, 0);

    if (loading) {
        return (
            <div className="page-shell">
                <div className="content-container checkout-empty">
                    <p>Loading checkout…</p>
                </div>
            </div>
        );
    }

    if (!items.length) {
        return (
            <div className="page-shell">
                <div className="content-container checkout-empty">
                    <h2>Your cart is empty</h2>
                    <p>Add a product before proceeding to checkout.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="page-shell">
            <div className="content-container checkout-layout">

                <div className="checkout-card summary-card">
                    <div className="section-header checkout-header">
                        <div>
                            <p className="eyebrow">Review</p>
                            <h2>Checkout</h2>
                        </div>
                    </div>

                    {items.map((item, index) => {
                        const product = productMap[item.productId] || {};
                        const unitPrice = Number(product.price || 0);
                        const lineTotal = unitPrice * item.quantity;

                        return (
                            <div
                                className="checkout-item"
                                key={`${item.productId}-${index}`}
                            >
                                <div>
                                    <h3>
                                        {product.name || `Product ${item.productId}`}
                                    </h3>
                                    <p>Quantity: {item.quantity}</p>
                                </div>

                                <div className="checkout-item-pricing">
                                    <span>${unitPrice.toFixed(2)} each</span>
                                    <strong>${lineTotal.toFixed(2)}</strong>
                                </div>
                            </div>
                        );
                    })}

                    <div className="checkout-total-row">
                        <span>Total</span>
                        <strong>${subtotal.toFixed(2)}</strong>
                    </div>
                </div>

                <div className="checkout-card payment-card">
                    <div className="section-header checkout-header">
                        <div>
                            <p className="eyebrow">Secure payment</p>
                            <h2>Payment details</h2>
                        </div>
                    </div>

                    <p className="secure-note">
                        Card fields are securely powered by Braintree.
                    </p>

                    <div className="hosted-fields">
                        <div className="hosted-field">
                            <label htmlFor="card-number">Card Number</label>
                            <div id="card-number" className="braintree-input" />
                        </div>

                        <div className="hosted-field-row">
                            <div className="hosted-field">
                                <label htmlFor="expiration-date">
                                    Expiration Date
                                </label>
                                <div
                                    id="expiration-date"
                                    className="braintree-input"
                                />
                            </div>

                            <div className="hosted-field">
                                <label htmlFor="cvv">CVV</label>
                                <div id="cvv" className="braintree-input" />
                            </div>
                        </div>
                    </div>

                    {initError && (
                        <div className="error-box">{initError}</div>
                    )}

                    {tokenizationError && (
                        <div className="error-box">{tokenizationError}</div>
                    )}

                    {statusMessage && (
                        <div className="success-box">{statusMessage}</div>
                    )}

                    <button
                        className="primary-btn checkout-btn"
                        onClick={handlePlaceOrder}
                        disabled={
                            processing ||
                            !!initError ||
                            !isHostedFieldsReady ||
                            checkoutComplete
                        }
                    >
                        {processing ? "Processing..." : "Place Order"}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default Checkout;
