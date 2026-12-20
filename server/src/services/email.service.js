import nodemailer from "nodemailer";

export class EmailDeliveryError extends Error {
    constructor(message, options) {
        super(message, options);
        this.name = "EmailDeliveryError";
        this.code = "EMAIL_DELIVERY_FAILED";
    }
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

function requiredSmtpConfig() {
    const {
        EMAIL_HOST = "smtp.gmail.com",
        EMAIL_PORT = "587",
        EMAIL_USER,
        EMAIL_PASSWORD,
        EMAIL_FROM
    } = process.env;
    const missing = [];

    if (!EMAIL_USER) missing.push("EMAIL_USER (your full email address)");
    if (!EMAIL_PASSWORD) missing.push("EMAIL_PASSWORD (your SMTP or app password)");
    if (!EMAIL_FROM) missing.push("EMAIL_FROM (your verified sender address)");

    if (missing.length > 0) {
        throw new EmailDeliveryError(`SMTP email is not configured. Missing: ${missing.join(", ")}.`);
    }

    const port = Number(EMAIL_PORT);
    if (![465, 587].includes(port)) {
        throw new EmailDeliveryError("SMTP port must be 465 or 587.");
    }

    return { host: EMAIL_HOST, user: EMAIL_USER, password: EMAIL_PASSWORD, from: EMAIL_FROM, port };
}

function createTransporter({ host, user, password, port }) {
    return nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: port === 587,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
        auth: { user, pass: password }
    });
}

export async function sendOtpEmail(email, otp) {
    const { host, user, password, from, port } = requiredSmtpConfig();
    const transporter = createTransporter({ host, user, password, port });

    try {
        await transporter.sendMail({
            from,
            to: email,
            subject: "SmartLib verification code",
            text: `Your SmartLib verification code is ${otp}. It expires in 5 minutes. Do not share this code with anyone.`,
            html: `<p>Your SmartLib verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${otp}</p><p>It expires in 5 minutes. Do not share this code with anyone.</p>`
        });

        console.info("SmartLib verification email accepted by SMTP provider.");
        return { delivered: true, method: "smtp" };
    } catch (error) {
        // Do not log addresses, OTP values, API credentials, or raw provider responses.
        console.error("SMTP provider could not send the SmartLib verification email.");
        throw new EmailDeliveryError("SMTP provider could not send the verification email. Check the server, credentials, and verified sender address.", { cause: error });
    }
}

export async function sendOtpDeliveryTest(email) {
    const { host, user, password, from, port } = requiredSmtpConfig();
    const transporter = createTransporter({ host, user, password, port });

    try {
        await transporter.sendMail({
            from,
            to: email,
            subject: "SmartLib OTP email delivery test",
            text: "This message checks SmartLib's OTP email delivery. No account was created and there is no verification code to use.",
            html: "<p>This message checks SmartLib’s OTP email delivery.</p><p>No account was created and there is no verification code to use.</p>"
        });
        console.info("SmartLib OTP delivery test accepted by SMTP provider.");
        return { delivered: true, method: "smtp" };
    } catch (error) {
        console.error("SMTP provider could not send the SmartLib OTP delivery test.");
        throw new EmailDeliveryError("SMTP provider could not send the OTP delivery test.", { cause: error });
    }
}

export async function sendLibrarianInviteEmail(email, inviteCode) {
    const { host, user, password, from, port } = requiredSmtpConfig();
    const transporter = createTransporter({ host, user, password, port });

    try {
        await transporter.sendMail({
            from,
            to: email,
            subject: "SmartLib private librarian invitation code",
            text: [
                "Your SmartLib librarian invitation code is:",
                "",
                inviteCode,
                "",
                "Use this code only when registering a trusted librarian. Register first with this email address to activate your SmartLib super-admin account.",
                "The code remains valid until it is rotated in the Vercel production environment. Keep it private and do not forward this email."
            ].join("\n"),
            html: `<p>Your SmartLib librarian invitation code is:</p><p style="font-size:22px;font-weight:bold;letter-spacing:2px;word-break:break-all">${inviteCode}</p><p>Use this code only when registering a trusted librarian. Register first with this email address to activate your SmartLib super-admin account.</p><p>The code remains valid until it is rotated in the Vercel production environment. Keep it private and do not forward this email.</p>`
        });

        console.info("SmartLib librarian invitation email accepted by SMTP provider.");
        return { delivered: true, method: "smtp" };
    } catch (error) {
        console.error("SMTP provider could not send the SmartLib librarian invitation.");
        throw new EmailDeliveryError("SMTP provider could not send the librarian invitation email.", { cause: error });
    }
}

export async function sendPasswordResetEmail(email, otp) {
    const { host, user, password, from, port } = requiredSmtpConfig();
    const transporter = createTransporter({ host, user, password, port });
    try {
        await transporter.sendMail({
            from,
            to: email,
            subject: "Reset your SmartLib password",
            text: `Your SmartLib password reset code is ${otp}. It expires in 5 minutes. If you did not request this, ignore this email.`,
            html: `<p>Your SmartLib password reset code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${otp}</p><p>It expires in 5 minutes. If you did not request this, ignore this email.</p>`
        });
        console.info("SmartLib password reset email accepted by SMTP provider.");
        return { delivered: true, method: "smtp" };
    } catch (error) {
        console.error("SMTP provider could not send the SmartLib password reset email.");
        throw new EmailDeliveryError("SMTP provider could not send the password reset email.", { cause: error });
    }
}

export async function sendLibrarianRegistrationInvite(email, inviteCode) {
    const { host, user, password, from, port } = requiredSmtpConfig();
    const transporter = createTransporter({ host, user, password, port });
    try {
        await transporter.sendMail({
            from,
            to: email,
            subject: "Your SmartLib librarian invitation",
            text: `You have been invited to register as a SmartLib librarian. Your invitation code is ${inviteCode}. It is tied to ${email} and expires in 7 days. Complete email verification during registration.`,
            html: `<p>You have been invited to register as a SmartLib librarian.</p><p>Your invitation code is:</p><p style="font-size:22px;font-weight:bold;letter-spacing:2px;word-break:break-all">${escapeHtml(inviteCode)}</p><p>This code is tied to ${escapeHtml(email)} and expires in 7 days. Complete email verification during registration.</p>`
        });
        console.info("SmartLib individual librarian invitation accepted by SMTP provider.");
        return { delivered: true, method: "smtp" };
    } catch (error) {
        console.error("SMTP provider could not send the individual librarian invitation.");
        throw new EmailDeliveryError("SMTP provider could not send the invitation email.", { cause: error });
    }
}
