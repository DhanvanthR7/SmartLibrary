import { sendLibrarianInviteEmail } from "../src/services/email.service.js";

if (process.env.SMARTLIB_SEND_BOOTSTRAP_CODE !== "true") {
    process.exit(0);
}

const adminEmail = process.env.LIBRARIAN_ADMIN_EMAIL;
const bootstrapCode = process.env.LIBRARIAN_INVITE_CODE;
if (!adminEmail || !bootstrapCode) {
    console.error("Bootstrap invitation could not be sent because its production settings are missing.");
    process.exitCode = 1;
} else {
    try {
        await sendLibrarianInviteEmail(adminEmail, bootstrapCode);
        console.info("Configured SmartLib bootstrap invitation sent to the admin mailbox.");
    } catch (error) {
        console.error(`Bootstrap invitation could not be sent: ${error.message}`);
        process.exitCode = 1;
    }
}
