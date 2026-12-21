import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Checkout from "./Checkout";
import API from "../services/api";
import * as braintree from "braintree-web";

const mockNavigate = jest.fn();

jest.mock("../services/api", () => ({
    __esModule: true,
    default: {
        get: jest.fn(),
        post: jest.fn(),
        delete: jest.fn(),
    },
}));

jest.mock("react-router-dom", () => ({
    ...jest.requireActual("react-router-dom"),
    useNavigate: () => mockNavigate,
}));

jest.mock("braintree-web", () => ({
    client: {
        create: jest.fn(),
    },
    hostedFields: {
        create: jest.fn(),
    },
}));

describe("Checkout payment submission", () => {
    let resolveFirstPayment;

    beforeEach(() => {
        jest.clearAllMocks();

        API.get.mockImplementation((path) => {
            if (path === "/api/cart") {
                return Promise.resolve({
                    data: {
                        items: [{ productId: "product-1", quantity: 1 }],
                    },
                });
            }

            if (path === "/api/products") {
                return Promise.resolve({
                    data: [{ id: "product-1", name: "Item", price: 10 }],
                });
            }

            return Promise.reject(new Error(`Unexpected GET ${path}`));
        });

        API.post.mockImplementation((path) => {
            if (path === "/api/checkout-sessions") {
                return Promise.resolve({
                    data: {
                        checkoutSessionId: "session-1",
                        orderId: "order-1",
                        order: {
                            items: [{
                                productId: "product-1",
                                productName: "Item",
                                quantity: 1,
                                unitPrice: 10,
                            }],
                            totalAmount: 10,
                        },
                    },
                });
            }

            if (path === "/api/payments/client-token") {
                return Promise.resolve({
                    data: { clientToken: "client-token" },
                });
            }

            if (path === "/api/payments/submit") {
                if (!resolveFirstPayment) {
                    return new Promise((resolve) => {
                        resolveFirstPayment = resolve;
                    });
                }

                return Promise.resolve({
                    data: { status: "FAILED" },
                });
            }

            return Promise.reject(new Error(`Unexpected POST ${path}`));
        });

        braintree.client.create.mockResolvedValue({});
        braintree.hostedFields.create.mockResolvedValue({
            tokenize: jest.fn().mockResolvedValue({ nonce: "payment-nonce" }),
            teardown: jest.fn().mockResolvedValue(undefined),
        });
    });

    test("guards rapid submissions and reuses the order key on retry", async () => {
        render(<Checkout />);

        const placeOrderButton = await screen.findByRole("button", {
            name: "Place Order",
        });
        await waitFor(() => expect(placeOrderButton).toBeEnabled());

        await act(async () => {
            fireEvent.click(placeOrderButton);
            fireEvent.click(placeOrderButton);
        });

        await waitFor(() => {
            expect(
                API.post.mock.calls.filter(
                    ([path]) => path === "/api/payments/submit"
                )
            ).toHaveLength(1);
        });

        await act(async () => {
            resolveFirstPayment({ data: { status: "FAILED" } });
        });

        await screen.findByText(/payment could not be completed/i);
        fireEvent.click(placeOrderButton);

        await waitFor(() => {
            expect(
                API.post.mock.calls.filter(
                    ([path]) => path === "/api/payments/submit"
                )
            ).toHaveLength(2);
        });

        const paymentRequests = API.post.mock.calls.filter(
            ([path]) => path === "/api/payments/submit"
        );
        const firstRequest = paymentRequests[0][1];
        const retryRequest = paymentRequests[1][1];

        expect(firstRequest).toEqual({
            orderId: "order-1",
            idempotencyKey: expect.any(String),
            paymentMethodNonce: "payment-nonce",
        });
        expect(retryRequest).toEqual({
            orderId: "order-1",
            idempotencyKey: firstRequest.idempotencyKey,
            paymentMethodNonce: "payment-nonce",
        });
    });
});
