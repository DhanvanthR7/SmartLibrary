import { sendOtpDeliveryTest } from "../src/services/email.service.js";

if (process.env.SMARTLIB_SEND_OTP_DELIVERY_TEST !== "true") {
    process.exit(0);
}

const recipient = process.env.LIBRARIAN_ADMIN_EMAIL;
if (!recipient) {
    console.error("OTP email delivery test requested, but LIBRARIAN_ADMIN_EMAIL is unavailable.");
    process.exitCode = 1;
} else {
    try {
        await sendOtpDeliveryTest(recipient);
    } catch (error) {
        console.error(`OTP email delivery test failed: ${error.message}`);
        // A mail provider check should report its result without taking down a healthy deployment.
    }
}
