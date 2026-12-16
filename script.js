// ============================================
// EXPENSE TRACKER - COMMERCIAL VERSION
// Supabase Authentication + Database
// Subscriptions + MTN MoMo Manual Verification
// Subscription Expiry Reminders + Automatic Access Check
// User Notification Center
// Created & Owned by Frank Mugiraneza
// ============================================


// 1. SUPABASE CONFIGURATION

const SUPABASE_URL = "https://pooshhokawkfnmozezcw.supabase.co";

const SUPABASE_ANON_KEY =
    "sb_publishable_CPhWlN6yiyovu6nDzXe9BQ_FbeDF6bq";

const ADMIN_USER_ID = "0157ffa2-56f2-4eab-b895-e27f064a1d35";

const MOMO_NUMBER = "0786215745";
const MOMO_ACCOUNT_NAME = "Frank Mugiraneza";

const SUBSCRIPTION_PLANS = {
    monthly: {
        name: "Monthly",
        amount: 3000,
        duration: "1 month"
    },
    yearly: {
        name: "Yearly",
        amount: 30000,
        duration: "1 year"
    }
};

const { createClient } = window.supabase;

const supabaseClient = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);


// 2. APPLICATION STATE

let currentUser = null;
let currentProfile = null;
let transactions = [];
let editingTransactionId = null;

let accessCheckInterval = null;
let accessCheckInProgress = false;
let dashboardLoadInProgress = false;
let signingOut = false;


// 3. HTML ELEMENTS

const authSection = document.getElementById("auth-section");
const statusSection = document.getElementById("status-section");
const dashboardSection = document.getElementById("dashboard-section");
const adminSection = document.getElementById("admin-section");

const subscriptionPaymentSection =
    document.getElementById("subscription-payment-section");

const subscriptionPaymentContainer =
    document.getElementById("subscription-payment");

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const transactionForm = document.getElementById("transaction-form");

const authTitle = document.getElementById("auth-title");
const authSubtitle = document.getElementById("auth-subtitle");
const authSwitch = document.getElementById("auth-switch");
const authMessage = document.getElementById("auth-message");

const statusTitle = document.getElementById("status-title");
const statusMessage = document.getElementById("status-message");

const userName = document.getElementById("user-name");
const trialInfo = document.getElementById("trial-info");

const transactionList = document.getElementById("transaction-list");
const searchInput = document.getElementById("search");

const adminMessage = document.getElementById("admin-message");
const usersList = document.getElementById("users-list");

const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");
const currencyInput = document.getElementById("currency");
const categoryInput = document.getElementById("category");
const dateInput = document.getElementById("date");
const typeInput = document.getElementById("type");

const notificationSection =
    document.getElementById("notification-section");

const notificationsToggle =
    document.getElementById("notifications-toggle");

const notificationsPanel =
    document.getElementById("notifications-panel");

const notificationsClose =
    document.getElementById("notifications-close");

const notificationsList =
    document.getElementById("notifications-list");

const notificationCount =
    document.getElementById("notification-count");

const notificationsMessage =
    document.getElementById("notifications-message");


// 4. HELPER FUNCTIONS

function showMessage(element, message, isError = false) {
    if (!element) return;

    element.textContent = message;
    element.style.color = isError ? "#dc2626" : "#16a34a";
}


function hideAllSections() {
    if (authSection) authSection.hidden = true;
    if (statusSection) statusSection.hidden = true;
    if (dashboardSection) dashboardSection.hidden = true;
    if (adminSection) adminSection.hidden = true;

    if (subscriptionPaymentSection) {
        subscriptionPaymentSection.hidden = true;
    }
}


function getToday() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


function formatMoney(amount, currency) {
    const value = Number(amount) || 0;

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: currency === "RWF" ? 0 : 2,
        maximumFractionDigits: currency === "RWF" ? 0 : 2
    }).format(value);
}


function formatDate(dateString) {
    if (!dateString) return "Not available";

    const date = new Date(dateString + "T00:00:00");

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}


function formatDateTime(dateString) {
    if (!dateString) return "Not started";

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
        return "Not available";
    }

    return date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}


function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;

    return element;
}


function isAdminUser() {
    return Boolean(
        currentUser &&
        currentProfile &&
        currentUser.id === ADMIN_USER_ID &&
        currentProfile.role === "admin"
    );
}


function hasCurrentAccess() {
    if (!currentUser || !currentProfile) {
        return false;
    }

    if (isAdminUser()) {
        return true;
    }

    if (currentProfile.approval_status !== "approved") {
        return false;
    }

    const now = new Date();

    const subscriptionEnd = currentProfile.subscription_ends_at
        ? new Date(currentProfile.subscription_ends_at)
        : null;

    const subscriptionActive =
        currentProfile.subscription_status === "active" &&
        subscriptionEnd &&
        !Number.isNaN(subscriptionEnd.getTime()) &&
        subscriptionEnd > now;

    if (subscriptionActive) {
        return true;
    }

    const trialEnd = currentProfile.trial_ends_at
        ? new Date(currentProfile.trial_ends_at)
        : null;

    const trialActive =
        trialEnd &&
        !Number.isNaN(trialEnd.getTime()) &&
        trialEnd > now;

    return Boolean(trialActive);
}


// 5. PROFILE REFRESH AND ACCESS CONTROL

async function refreshCurrentProfile() {
    if (!currentUser) return null;

    const userId = currentUser.id;

    const { data, error } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

    if (error) {
        console.error("Profile refresh failed:", error);
        return null;
    }

    // Ignore a response belonging to a previous signed-in user.
    if (!currentUser || currentUser.id !== userId) {
        return null;
    }

    return data;
}


async function checkAccessExpiry() {
    if (
        !currentUser ||
        !currentProfile ||
        isAdminUser() ||
        accessCheckInProgress
    ) {
        return;
    }

    accessCheckInProgress = true;

    try {
        const previousProfile = currentProfile;
        const previousAccess = hasCurrentAccess();

        const freshProfile = await refreshCurrentProfile();

        if (!freshProfile) return;

        currentProfile = freshProfile;

        const profileChanged =
            previousProfile.approval_status !== freshProfile.approval_status ||
            previousProfile.subscription_status !== freshProfile.subscription_status ||
            previousProfile.subscription_ends_at !== freshProfile.subscription_ends_at ||
            previousProfile.trial_ends_at !== freshProfile.trial_ends_at ||
            previousProfile.subscription_plan !== freshProfile.subscription_plan ||
            previousProfile.role !== freshProfile.role;

        const currentAccess = hasCurrentAccess();

        // Re-render if access, approval, suspension or subscription changed.
        // Also re-render when the trial/subscription expires because time passed.
        if (
            profileChanged ||
            previousAccess !== currentAccess ||
            !currentAccess
        ) {
            await loadUserDashboard(currentUser, freshProfile);
        }

    } catch (error) {
        console.error("Access expiry check failed:", error);

    } finally {
        accessCheckInProgress = false;
    }
}


function startAccessExpiryChecker() {
    stopAccessExpiryChecker();

    if (isAdminUser()) return;

    accessCheckInterval = setInterval(() => {
        checkAccessExpiry();
    }, 30000);
}


function stopAccessExpiryChecker() {
    if (accessCheckInterval) {
        clearInterval(accessCheckInterval);
        accessCheckInterval = null;
    }
}


// Refresh profile when the user returns to the browser tab.

document.addEventListener("visibilitychange", () => {
    if (
        document.visibilityState === "visible" &&
        currentUser &&
        currentProfile &&
        !isAdminUser()
    ) {
        checkAccessExpiry();
    }
});


window.addEventListener("focus", () => {
    if (
        currentUser &&
        currentProfile &&
        !isAdminUser()
    ) {
        checkAccessExpiry();
    }
});


// 6. SUBSCRIPTION EXPIRY REMINDER

function updateSubscriptionReminder(
    profile,
    now,
    trialActive,
    subscriptionActive
) {
    const notice = document.getElementById("subscription-notice");
    const title = document.getElementById("subscription-notice-title");
    const message = document.getElementById("subscription-notice-message");
    const daysElement = document.getElementById("subscription-days-left");

    if (!notice || !title || !message || !daysElement) {
        return;
    }

    notice.hidden = true;

    let endDate = null;
    let periodName = "";

    if (subscriptionActive) {
        endDate = new Date(profile.subscription_ends_at);
        periodName = "Paid subscription";

    } else if (trialActive) {
        endDate = new Date(profile.trial_ends_at);
        periodName = "Free trial";
    }

    if (!endDate || Number.isNaN(endDate.getTime())) {
        return;
    }

    const remainingMilliseconds = endDate - now;

    const remainingDays = Math.ceil(
        remainingMilliseconds / (1000 * 60 * 60 * 24)
    );

    if (remainingDays > 5 || remainingDays <= 0) {
        return;
    }

    notice.hidden = false;

    title.textContent = `${periodName} is ending soon`;

    daysElement.textContent =
        `${remainingDays} day(s) remaining`;

    message.textContent =
        `Your ${periodName.toLowerCase()} will expire on ${formatDateTime(endDate.toISOString())}. Please prepare your subscription payment to continue using Expense Tracker.`;
}


// 7. USER NOTIFICATION CENTER

async function loadUserNotifications() {
    if (
        !currentUser ||
        !currentProfile ||
        isAdminUser() ||
        !hasCurrentAccess() ||
        !notificationsList
    ) {
        return;
    }

    notificationsList.replaceChildren();

    notificationsList.appendChild(
        createElement("li", "empty-message", "Loading notifications...")
    );

    try {
        const userId = currentUser.id;

        const { data, error } = await supabaseClient
            .from("notifications")
            .select(
                "id, notification_type, title, message, subscription_ends_at, created_at, read_at"
            )
            .eq("user_id", userId)
            .order("created_at", { ascending: false });

        if (error) throw error;

        if (!currentUser || currentUser.id !== userId) return;

        const notificationItems = data || [];

        notificationsList.replaceChildren();

        const unreadCount = notificationItems.filter(
            notification => !notification.read_at
        ).length;

        if (notificationCount) {
            notificationCount.textContent = String(unreadCount);
            notificationCount.hidden = unreadCount === 0;
        }

        if (notificationItems.length === 0) {
            notificationsList.appendChild(
                createElement("li", "empty-message", "No notifications yet.")
            );

            return;
        }

        notificationItems.forEach(notification => {
            const item = createElement(
                "li",
                notification.read_at
                    ? "notification-item read"
                    : "notification-item unread"
            );

            const content = createElement("div", "notification-content");

            const title = createElement(
                "h4",
                "notification-title",
                notification.title
            );

            const message = createElement(
                "p",
                "notification-text",
                notification.message
            );

            const date = createElement(
                "small",
                "notification-date",
                `Received: ${formatDateTime(notification.created_at)}`
            );

            content.append(title, message, date);
            item.appendChild(content);

            if (!notification.read_at) {
                const readButton = createElement(
                    "button",
                    "notification-read-button",
                    "Mark as read"
                );

                readButton.type = "button";

                readButton.addEventListener("click", () => {
                    markNotificationAsRead(
                        notification.id,
                        readButton
                    );
                });

                item.appendChild(readButton);

            } else {
                item.appendChild(
                    createElement("small", "notification-read-label", "Read")
                );
            }

            notificationsList.appendChild(item);
        });

    } catch (error) {
        console.error("Could not load notifications:", error);

        notificationsList.replaceChildren();

        notificationsList.appendChild(
            createElement(
                "li",
                "empty-message",
                "Could not load notifications. Please try again."
            )
        );
    }
}


async function markNotificationAsRead(notificationId, button) {
    if (
        !currentUser ||
        !currentProfile ||
        isAdminUser() ||
        !hasCurrentAccess()
    ) {
        return;
    }

    button.disabled = true;
    button.textContent = "Updating...";

    try {
        const { error } = await supabaseClient
            .from("notifications")
            .update({
                read_at: new Date().toISOString()
            })
            .eq("id", notificationId)
            .eq("user_id", currentUser.id)
            .is("read_at", null);

        if (error) throw error;

        showMessage(
            notificationsMessage,
            "Notification marked as read."
        );

        await loadUserNotifications();

    } catch (error) {
        console.error("Could not update notification:", error);

        showMessage(
            notificationsMessage,
            "Could not mark notification as read. Please try again.",
            true
        );

        button.disabled = false;
        button.textContent = "Mark as read";
    }
}


// Open and close notification panel.

if (notificationsToggle) {
    notificationsToggle.addEventListener("click", async () => {
        if (!notificationsPanel) return;

        const willOpen = notificationsPanel.hidden;

        notificationsPanel.hidden = !willOpen;

        notificationsToggle.setAttribute(
            "aria-expanded",
            String(willOpen)
        );

        if (willOpen) {
            await loadUserNotifications();
        }
    });
}


if (notificationsClose) {
    notificationsClose.addEventListener("click", () => {
        if (!notificationsPanel) return;

        notificationsPanel.hidden = true;

        notificationsToggle?.setAttribute(
            "aria-expanded",
            "false"
        );
    });
}


function resetNotifications() {
    if (notificationsPanel) {
        notificationsPanel.hidden = true;
    }

    if (notificationsToggle) {
        notificationsToggle.setAttribute("aria-expanded", "false");
    }

    if (notificationsList) {
        notificationsList.replaceChildren();

        notificationsList.appendChild(
            createElement("li", "empty-message", "No notifications yet.")
        );
    }

    if (notificationCount) {
        notificationCount.textContent = "0";
        notificationCount.hidden = true;
    }

    if (notificationsMessage) {
        notificationsMessage.textContent = "";
    }

    if (notificationSection) {
        notificationSection.hidden = true;
    }
}


// 8. AUTHENTICATION SCREEN

const showSignupButton = document.getElementById("show-signup");

if (showSignupButton) {
    showSignupButton.addEventListener("click", () => {
        loginForm.hidden = true;
        signupForm.hidden = false;

        authTitle.textContent = "Create your account";
        authSubtitle.textContent = "Join Expense Tracker today.";

        authSwitch.replaceChildren();

        const text = document.createTextNode("Already have an account? ");
        const button = createElement("button", "text-button", "Sign in");

        button.type = "button";
        button.addEventListener("click", showLoginForm);

        authSwitch.append(text, button);

        showMessage(authMessage, "");
    });
}


function showLoginForm() {
    loginForm.hidden = false;
    signupForm.hidden = true;

    authTitle.textContent = "Welcome back";
    authSubtitle.textContent = "Sign in to manage your finances.";

    authSwitch.replaceChildren();

    const text = document.createTextNode("Don't have an account? ");
    const button = createElement("button", "text-button", "Create one");

    button.type = "button";

    button.addEventListener("click", () => {
        showSignupButton?.click();
    });

    authSwitch.append(text, button);

    showMessage(authMessage, "");
}


// 9. SIGN UP

signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = document.getElementById("signup-name").value.trim();
    const email = document.getElementById("signup-email").value.trim();
    const password = document.getElementById("signup-password").value;

    const submitButton = signupForm.querySelector("button[type='submit']");

    submitButton.disabled = true;
    submitButton.textContent = "Creating account...";

    try {
        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: name
                }
            }
        });

        if (error) throw error;

        if (data.session && data.user) {
            await loadUserDashboard(data.user);

        } else {
            showMessage(
                authMessage,
                "Account created. Check your email to confirm your address. Your account will then wait for Super Admin approval."
            );

            signupForm.reset();
        }

    } catch (error) {
        showMessage(authMessage, error.message, true);

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Create Account";
    }
});


// 10. LOGIN

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;

    const submitButton = loginForm.querySelector("button[type='submit']");

    submitButton.disabled = true;
    submitButton.textContent = "Signing in...";

    try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        await loadUserDashboard(data.user);

    } catch (error) {
        showMessage(authMessage, error.message, true);

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Sign In";
    }
});


// 11. LOAD USER PROFILE AND CHECK ACCESS

async function loadUserDashboard(user, knownProfile = null) {
    if (!user) return;

    if (dashboardLoadInProgress) {
        return;
    }

    dashboardLoadInProgress = true;

    try {
        hideAllSections();
        resetNotifications();

        currentUser = user;

        let profile = knownProfile;

        if (!profile) {
            const { data, error } = await supabaseClient
                .from("profiles")
                .select("*")
                .eq("id", user.id)
                .single();

            if (error || !data) {
                currentProfile = null;

                showMessage(
                    authMessage,
                    "Your account profile could not be loaded. Please contact the administrator.",
                    true
                );

                authSection.hidden = false;
                return;
            }

            profile = data;
        }

        // Make sure this profile belongs to the currently signed-in user.
        if (!currentUser || currentUser.id !== user.id) {
            return;
        }

        currentProfile = profile;

        // SUPER ADMIN

        if (isAdminUser()) {
            stopAccessExpiryChecker();

            dashboardSection.hidden = false;
            adminSection.hidden = false;

            userName.textContent = profile.full_name || "Super Admin";
            trialInfo.textContent = "Super Admin account";

            const notice = document.getElementById("subscription-notice");

            if (notice) notice.hidden = true;
            if (notificationSection) notificationSection.hidden = true;

            await loadTransactions();
            await loadAdminUsers();
            await loadAdminSubscriptions();

            return;
        }

        // PENDING APPROVAL

        if (profile.approval_status === "pending") {
            stopAccessExpiryChecker();

            transactions = [];

            showStatus(
                "Account awaiting approval",
                "Your account has been created successfully. Please wait for the Super Admin to approve it. Your 14-day free trial starts after approval."
            );

            return;
        }

        // SUSPENDED ACCOUNT

        if (profile.approval_status === "suspended") {
            stopAccessExpiryChecker();

            transactions = [];

            showStatus(
                "Account suspended",
                "Your account is currently suspended. Please contact the administrator for assistance."
            );

            return;
        }

        // OTHER UNAPPROVED STATUS

        if (profile.approval_status !== "approved") {
            stopAccessExpiryChecker();

            transactions = [];

            showStatus(
                "Account unavailable",
                "Your account does not currently have access. Please contact the administrator."
            );

            return;
        }

        const now = new Date();

        // PAID SUBSCRIPTION

        const subscriptionEnd = profile.subscription_ends_at
            ? new Date(profile.subscription_ends_at)
            : null;

        const subscriptionActive =
            profile.subscription_status === "active" &&
            subscriptionEnd &&
            !Number.isNaN(subscriptionEnd.getTime()) &&
            subscriptionEnd > now;

        if (subscriptionActive) {
            dashboardSection.hidden = false;

            if (subscriptionPaymentSection) {
                subscriptionPaymentSection.hidden = false;
            }

            if (notificationSection) {
                notificationSection.hidden = false;
            }

            userName.textContent = profile.full_name || user.email;

            trialInfo.textContent =
                `${profile.subscription_plan || "Paid"} subscription active. Ends ${formatDateTime(profile.subscription_ends_at)}.`;

            updateSubscriptionReminder(
                profile,
                now,
                false,
                true
            );

            await loadTransactions();
            await loadUserNotifications();
            await renderSubscriptionPayment();

            startAccessExpiryChecker();

            return;
        }

        // FREE TRIAL

        if (!profile.trial_ends_at) {
            stopAccessExpiryChecker();

            showStatus(
                "Trial not configured",
                "Your account has been approved, but its trial period has not been configured. Please contact the administrator."
            );

            return;
        }

        const trialEnd = new Date(profile.trial_ends_at);

        if (
            !Number.isNaN(trialEnd.getTime()) &&
            trialEnd > now
        ) {
            const remainingMilliseconds = trialEnd - now;

            const remainingDays = Math.ceil(
                remainingMilliseconds / (1000 * 60 * 60 * 24)
            );

            dashboardSection.hidden = false;

            if (subscriptionPaymentSection) {
                subscriptionPaymentSection.hidden = false;
            }

            if (notificationSection) {
                notificationSection.hidden = false;
            }

            userName.textContent = profile.full_name || user.email;

            trialInfo.textContent =
                `Free trial: ${remainingDays} day(s) remaining. Ends ${formatDateTime(profile.trial_ends_at)}.`;

            updateSubscriptionReminder(
                profile,
                now,
                true,
                false
            );

            await loadTransactions();
            await loadUserNotifications();
            await renderSubscriptionPayment();

            startAccessExpiryChecker();

            return;
        }

        // EXPIRED TRIAL AND NO ACTIVE SUBSCRIPTION

        stopAccessExpiryChecker();

        transactions = [];

        if (transactionList) {
            transactionList.replaceChildren();
        }

        showStatus(
            "Your access period has ended",
            "Your free trial or paid subscription has expired. Choose a subscription plan below and submit your payment reference. Your access will be restored after the administrator verifies your payment."
        );

        if (subscriptionPaymentSection) {
            subscriptionPaymentSection.hidden = false;
        }

        await renderSubscriptionPayment();

    } catch (error) {
        console.error("Could not load user dashboard:", error);

        hideAllSections();

        if (authSection) authSection.hidden = false;

        showMessage(
            authMessage,
            "Something went wrong while loading your account. Please refresh the page and try again.",
            true
        );

    } finally {
        dashboardLoadInProgress = false;
    }
}


function showStatus(title, message) {
    hideAllSections();

    resetNotifications();

    statusTitle.textContent = title;
    statusMessage.textContent = message;

    statusSection.hidden = false;
}


// 12. SUBSCRIPTION PAYMENT INTERFACE

async function renderSubscriptionPayment() {
    const paymentContainer = subscriptionPaymentContainer;

    if (!paymentContainer) {
        console.error(
            "Subscription payment container is missing from index.html."
        );

        return;
    }

    paymentContainer.replaceChildren();

    const heading = createElement(
        "h2",
        "",
        "Subscription & Payments"
    );

    const description = createElement(
        "p",
        "",
        "Choose a plan to continue using Expense Tracker. You can renew before your current access period expires."
    );

    paymentContainer.append(heading, description);

    const plansContainer = createElement("div", "subscription-plans");

    plansContainer.style.display = "grid";
    plansContainer.style.gridTemplateColumns =
        "repeat(auto-fit, minmax(200px, 1fr))";
    plansContainer.style.gap = "12px";
    plansContainer.style.margin = "20px 0";

    Object.entries(SUBSCRIPTION_PLANS).forEach(([key, plan]) => {
        const card = createElement("div", "subscription-plan");

        card.style.padding = "16px";
        card.style.border = "1px solid #d1d5db";
        card.style.borderRadius = "10px";

        const name = createElement("h3", "", plan.name);

        const price = createElement(
            "p",
            "",
            `${formatMoney(plan.amount, "RWF")} / ${key === "monthly" ? "month" : "year"}`
        );

        card.append(name, price);
        plansContainer.appendChild(card);
    });

    paymentContainer.appendChild(plansContainer);

    // MTN MOMO INSTRUCTIONS

    const paymentInstructions = createElement(
        "div",
        "payment-instructions"
    );

    paymentInstructions.style.background = "#f3f4f6";
    paymentInstructions.style.padding = "16px";
    paymentInstructions.style.borderRadius = "8px";

    const momoHeading = createElement(
        "h3",
        "",
        "MTN Mobile Money Payment"
    );

    const momoNumber = createElement(
        "p",
        "",
        `MoMo Number: ${MOMO_NUMBER}`
    );

    const accountName = createElement(
        "p",
        "",
        `Account Name: ${MOMO_ACCOUNT_NAME}`
    );

    const instruction = createElement(
        "p",
        "",
        "Send the exact subscription amount to this number. After payment, enter your transaction reference below. Your subscription will only be activated after the administrator verifies your payment."
    );

    paymentInstructions.append(
        momoHeading,
        momoNumber,
        accountName,
        instruction
    );

    paymentContainer.appendChild(paymentInstructions);

    // PAYMENT FORM

    const form = createElement("form", "subscription-form");

    form.style.marginTop = "20px";

    const planLabel = createElement(
        "label",
        "",
        "Select subscription plan"
    );

    planLabel.htmlFor = "subscription-plan";

    const planSelect = createElement("select");

    planSelect.id = "subscription-plan";
    planSelect.required = true;
    planSelect.style.display = "block";
    planSelect.style.width = "100%";
    planSelect.style.padding = "12px";
    planSelect.style.margin = "8px 0 16px";

    planSelect.add(
        new Option("Monthly - 3,000 RWF", "monthly")
    );

    planSelect.add(
        new Option("Yearly - 30,000 RWF", "yearly")
    );

    const referenceLabel = createElement(
        "label",
        "",
        "MoMo Transaction Reference"
    );

    referenceLabel.htmlFor = "payment-reference";

    const referenceInput = createElement("input");

    referenceInput.id = "payment-reference";
    referenceInput.type = "text";
    referenceInput.required = true;
    referenceInput.maxLength = 100;
    referenceInput.placeholder = "Enter your MoMo transaction ID";
    referenceInput.autocomplete = "off";

    referenceInput.style.display = "block";
    referenceInput.style.width = "100%";
    referenceInput.style.padding = "12px";
    referenceInput.style.margin = "8px 0 16px";
    referenceInput.style.boxSizing = "border-box";

    const submitButton = createElement(
        "button",
        "primary-button",
        "Submit Payment for Verification"
    );

    submitButton.type = "submit";

    const message = createElement("p", "payment-message");

    message.style.marginTop = "12px";

    form.append(
        planLabel,
        planSelect,
        referenceLabel,
        referenceInput,
        submitButton,
        message
    );

    paymentContainer.appendChild(form);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        if (!currentUser || !currentProfile) {
            showMessage(message, "Please sign in again.", true);
            return;
        }

        if (currentProfile.approval_status !== "approved") {
            showMessage(
                message,
                "Your account must be approved before submitting a subscription payment.",
                true
            );

            return;
        }

        const plan = planSelect.value;
        const reference = referenceInput.value.trim();

        if (!reference) {
            showMessage(
                message,
                "Please enter your payment reference.",
                true
            );

            return;
        }

        const selectedPlan = SUBSCRIPTION_PLANS[plan];

        if (!selectedPlan) {
            showMessage(
                message,
                "Please select a valid plan.",
                true
            );

            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Checking request...";

        try {
            const userId = currentUser.id;

            // Prevent another pending request from being submitted.
            const { data: pendingRequests, error: pendingError } =
                await supabaseClient
                    .from("subscription_requests")
                    .select("id")
                    .eq("user_id", userId)
                    .eq("status", "pending")
                    .limit(1);

            if (pendingError) throw pendingError;

            if (pendingRequests && pendingRequests.length > 0) {
                showMessage(
                    message,
                    "You already have a payment request waiting for verification. Please wait for the administrator to review it."
                );

                submitButton.textContent =
                    "Request Already Pending";

                await loadUserSubscriptionRequests();

                return;
            }

            submitButton.textContent = "Submitting...";

            const { error } = await supabaseClient
                .from("subscription_requests")
                .insert({
                console.log("Payment user ID:", userId);
console.log("Authenticated user ID:", currentUser?.id);

const { error } = await supabaseClient
    .from("subscription_requests")
    .insert({
        user_id: userId,
        plan,
        amount_rwf: selectedPlan.amount,
        payment_method: "MTN MoMo",
        payment_reference: reference
    });

if (error) {
    console.error("Payment submission error:", error);
    throw error;
}

console.log("Payment request submitted successfully.");

            showMessage(
                message,
                "Your payment reference has been submitted. Your request is pending administrator verification. Your access will not change until payment is approved."
            );

            referenceInput.value = "";

            submitButton.textContent = "Request Submitted";

            await loadUserSubscriptionRequests();

        } catch (error) {
            console.error("Could not submit payment request:", error);

            showMessage(
                message,
                error.message || "Could not submit payment request.",
                true
            );

            submitButton.disabled = false;
            submitButton.textContent =
                "Submit Payment for Verification";
        }
    });

    await loadUserSubscriptionRequests();
}


// 13. USER: VIEW OWN SUBSCRIPTION REQUESTS

async function loadUserSubscriptionRequests() {
    if (
        !currentUser ||
        !currentProfile ||
        currentProfile.approval_status !== "approved" ||
        isAdminUser()
    ) {
        return;
    }

    const paymentContainer = subscriptionPaymentContainer;

    if (!paymentContainer) return;

    let historyContainer =
        document.getElementById("my-subscription-requests");

    if (!historyContainer) {
        historyContainer = createElement(
            "div",
            "my-subscription-requests"
        );

        historyContainer.id = "my-subscription-requests";

        paymentContainer.appendChild(historyContainer);
    }

    historyContainer.replaceChildren();

    const heading = createElement(
        "h3",
        "",
        "My Payment Requests"
    );

    historyContainer.appendChild(heading);

    const userId = currentUser.id;

    const { data, error } = await supabaseClient
        .from("subscription_requests")
        .select("plan, amount_rwf, payment_reference, status, submitted_at")
        .eq("user_id", userId)
        .order("submitted_at", { ascending: false });

    if (!currentUser || currentUser.id !== userId) return;

    if (error) {
        historyContainer.appendChild(
            createElement("p", "", "Could not load payment history.")
        );

        console.error(error);
        return;
    }

    if (!data || data.length === 0) {
        historyContainer.appendChild(
            createElement(
                "p",
                "",
                "You have not submitted a payment request yet."
            )
        );

        return;
    }

    data.forEach(request => {
        const item = createElement(
            "div",
            "payment-history-item"
        );

        item.style.padding = "12px";
        item.style.margin = "10px 0";
        item.style.border = "1px solid #e5e7eb";
        item.style.borderRadius = "8px";

        const plan = createElement(
            "strong",
            "",
            `${request.plan.toUpperCase()} - ${formatMoney(request.amount_rwf, "RWF")}`
        );

        const reference = createElement(
            "p",
            "",
            `Reference: ${request.payment_reference}`
        );

        const status = createElement(
            "p",
            "",
            `Status: ${request.status.toUpperCase()}`
        );

        const submitted = createElement(
            "small",
            "",
            `Submitted: ${formatDateTime(request.submitted_at)}`
        );

        item.append(plan, reference, status, submitted);
        historyContainer.appendChild(item);
    });
}


// 14. LOAD TRANSACTIONS

async function loadTransactions() {
    if (!currentUser || !currentProfile || !transactionList) {
        return;
    }

    // Never recursively reload the dashboard from this function.
    if (!hasCurrentAccess()) {
        transactions = [];

        transactionList.replaceChildren();

        updateSummary();
        renderTransactions();

        return;
    }

    const userId = currentUser.id;

    transactionList.replaceChildren();

    transactionList.appendChild(
        createElement(
            "li",
            "empty-message",
            "Loading transactions..."
        )
    );

    const { data, error } = await supabaseClient
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .order("transaction_date", { ascending: false })
        .order("created_at", { ascending: false });

    if (!currentUser || currentUser.id !== userId) return;

    if (error) {
        transactionList.replaceChildren();

        transactionList.appendChild(
            createElement(
                "li",
                "empty-message",
                "Could not load transactions."
            )
        );

        console.error(error);
        return;
    }

    transactions = data || [];

    updateSummary();
    renderTransactions();
}


// 15. UPDATE CURRENCY SUMMARIES

function updateSummary() {
    const totals = {
        RWF: {
            income: 0,
            expenses: 0
        },

        USD: {
            income: 0,
            expenses: 0
        }
    };

    transactions.forEach(transaction => {
        const currency = transaction.currency;

        if (!totals[currency]) return;

        const amount = Number(transaction.amount) || 0;

        if (transaction.type === "income") {
            totals[currency].income += amount;
        } else {
            totals[currency].expenses += amount;
        }
    });

    const rwfBalance =
        totals.RWF.income - totals.RWF.expenses;

    const usdBalance =
        totals.USD.income - totals.USD.expenses;

    const summaryElements = {
        "rwf-balance": formatMoney(rwfBalance, "RWF"),
        "rwf-income": formatMoney(totals.RWF.income, "RWF"),
        "rwf-expenses": formatMoney(totals.RWF.expenses, "RWF"),
        "usd-balance": formatMoney(usdBalance, "USD"),
        "usd-income": formatMoney(totals.USD.income, "USD"),
        "usd-expenses": formatMoney(totals.USD.expenses, "USD")
    };

    Object.entries(summaryElements).forEach(([id, value]) => {
        const element = document.getElementById(id);

        if (element) {
            element.textContent = value;
        }
    });
}


// 16. DISPLAY TRANSACTIONS

function renderTransactions() {
    if (!transactionList) return;

    transactionList.replaceChildren();

    const searchTerm =
        searchInput ? searchInput.value.trim().toLowerCase() : "";

    const filteredTransactions = transactions.filter(transaction => {
        return (
            (transaction.description || "")
                .toLowerCase()
                .includes(searchTerm) ||

            (transaction.category || "")
                .toLowerCase()
                .includes(searchTerm) ||

            (transaction.type || "")
                .toLowerCase()
                .includes(searchTerm)
        );
    });

    if (filteredTransactions.length === 0) {
        transactionList.appendChild(
            createElement(
                "li",
                "empty-message",
                searchTerm
                    ? "No matching transactions found."
                    : "No transactions yet. Add your first transaction."
            )
        );

        return;
    }

    filteredTransactions.forEach(transaction => {
        const item = createElement("li", "transaction-item");

        const details = createElement("div", "transaction-details");

        const title = createElement(
            "strong",
            "",
            transaction.description
        );

        const meta = createElement(
            "small",
            "",
            `${transaction.category} • ${formatDate(transaction.transaction_date)} • ${transaction.currency}`
        );

        details.append(title, meta);

        const isIncome = transaction.type === "income";

        const amount = createElement(
            "strong",
            isIncome
                ? "transaction-income"
                : "transaction-expense",
            `${isIncome ? "+" : "-"}${formatMoney(transaction.amount, transaction.currency)}`
        );

        const actions = createElement("div", "transaction-actions");

        const editButton = createElement(
            "button",
            "edit-button",
            "Edit"
        );

        editButton.type = "button";

        editButton.addEventListener("click", () => {
            if (!hasCurrentAccess()) {
                checkAccessExpiry();
                return;
            }

            startEditing(transaction);
        });

        const deleteButton = createElement(
            "button",
            "delete-button",
            "Delete"
        );

        deleteButton.type = "button";

        deleteButton.addEventListener("click", () => {
            deleteTransaction(transaction.id);
        });

        actions.append(editButton, deleteButton);

        item.append(details, amount, actions);

        transactionList.appendChild(item);
    });
}


// 17. ADD OR UPDATE TRANSACTION

transactionForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !currentProfile) return;

    if (!hasCurrentAccess()) {
        alert(
            "Your access period has expired. Please choose a subscription plan."
        );

        await checkAccessExpiry();
        return;
    }

    const description = descriptionInput.value.trim();
    const amount = Number(amountInput.value);
    const currency = currencyInput.value;
    const category = categoryInput.value;
    const date = dateInput.value;
    const type = typeInput.value;

    if (
        !description ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !date ||
        !["RWF", "USD"].includes(currency) ||
        !["income", "expense"].includes(type)
    ) {
        alert("Please enter valid transaction details.");
        return;
    }

    const transactionData = {
        description,
        amount,
        currency,
        category,
        transaction_date: date,
        type
    };

    const submitButton =
        document.getElementById("submit-button");

    submitButton.disabled = true;

    submitButton.textContent = editingTransactionId
        ? "Updating..."
        : "Saving...";

    try {
        let result;

        if (editingTransactionId) {
            result = await supabaseClient
                .from("transactions")
                .update(transactionData)
                .eq("id", editingTransactionId)
                .eq("user_id", currentUser.id);

        } else {
            result = await supabaseClient
                .from("transactions")
                .insert({
                    ...transactionData,
                    user_id: currentUser.id
                });
        }

        if (result.error) throw result.error;

        transactionForm.reset();

        dateInput.value = getToday();

        cancelEditing();

        await loadTransactions();

    } catch (error) {
        alert("Could not save transaction: " + error.message);

        if (!hasCurrentAccess()) {
            await checkAccessExpiry();
        }

    } finally {
        submitButton.disabled = false;

        submitButton.textContent = editingTransactionId
            ? "Update Transaction"
            : "Add Transaction";
    }
});


// 18. EDIT TRANSACTION

function startEditing(transaction) {
    if (!hasCurrentAccess()) {
        checkAccessExpiry();
        return;
    }

    editingTransactionId = transaction.id;

    descriptionInput.value = transaction.description;
    amountInput.value = transaction.amount;
    currencyInput.value = transaction.currency;
    categoryInput.value = transaction.category;
    dateInput.value = transaction.transaction_date;
    typeInput.value = transaction.type;

    document.getElementById("form-title").textContent =
        "Edit Transaction";

    document.getElementById("submit-button").textContent =
        "Update Transaction";

    document.getElementById("cancel-edit").hidden = false;

    transactionForm.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
}


function cancelEditing() {
    editingTransactionId = null;

    transactionForm.reset();

    dateInput.value = getToday();

    document.getElementById("form-title").textContent =
        "Add New Transaction";

    document.getElementById("submit-button").textContent =
        "Add Transaction";

    document.getElementById("cancel-edit").hidden = true;
}


document.getElementById("cancel-edit")
    .addEventListener("click", cancelEditing);


// 19. DELETE TRANSACTION

async function deleteTransaction(id) {
    if (!currentUser || !hasCurrentAccess()) {
        await checkAccessExpiry();
        return;
    }

    const confirmed = confirm(
        "Are you sure you want to delete this transaction?"
    );

    if (!confirmed) return;

    try {
        const { error } = await supabaseClient
            .from("transactions")
            .delete()
            .eq("id", id)
            .eq("user_id", currentUser.id);

        if (error) throw error;

        if (editingTransactionId === id) {
            cancelEditing();
        }

        await loadTransactions();

    } catch (error) {
        alert("Could not delete transaction: " + error.message);

        if (!hasCurrentAccess()) {
            await checkAccessExpiry();
        }
    }
}


// 20. SEARCH TRANSACTIONS

if (searchInput) {
    searchInput.addEventListener("input", renderTransactions);
}


// 21. ADMIN: LOAD USERS

async function loadAdminUsers() {
    if (!isAdminUser() || !usersList) return;

    usersList.replaceChildren();

    const loadingRow = document.createElement("tr");
    const loadingCell = createElement("td", "", "Loading users...");

    loadingCell.colSpan = 5;
    loadingRow.appendChild(loadingCell);
    usersList.appendChild(loadingRow);

    const { data, error } = await supabaseClient
        .from("profiles")
        .select(
            "id, full_name, email, approval_status, trial_ends_at, created_at"
        )
        .neq("id", ADMIN_USER_ID)
        .order("created_at", { ascending: false });

    if (error) {
        usersList.replaceChildren();

        const row = document.createElement("tr");
        const cell = createElement("td", "", "Could not load users.");

        cell.colSpan = 5;
        row.appendChild(cell);
        usersList.appendChild(row);

        showMessage(adminMessage, error.message, true);

        return;
    }

    usersList.replaceChildren();

    if (!data || data.length === 0) {
        const row = document.createElement("tr");
        const cell = createElement("td", "", "No registered users yet.");

        cell.colSpan = 5;
        row.appendChild(cell);
        usersList.appendChild(row);

        return;
    }

    data.forEach(profile => {
        const row = document.createElement("tr");

        const nameCell = createElement(
            "td",
            "",
            profile.full_name || "Unnamed"
        );

        const emailCell = createElement(
            "td",
            "",
            profile.email || "No email"
        );

        const statusCell = createElement(
            "td",
            "",
            profile.approval_status
        );

        const trialCell = createElement(
            "td",
            "",
            formatDateTime(profile.trial_ends_at)
        );

        const actionCell = document.createElement("td");

        if (profile.approval_status === "pending") {
            const approveButton = createElement(
                "button",
                "primary-button",
                "Approve"
            );

            approveButton.type = "button";

            approveButton.addEventListener("click", () => {
                approveUser(profile.id, approveButton);
            });

            actionCell.appendChild(approveButton);

        } else if (profile.approval_status === "approved") {
            const suspendButton = createElement(
                "button",
                "delete-button",
                "Suspend"
            );

            suspendButton.type = "button";

            suspendButton.addEventListener("click", () => {
                suspendUser(profile.id, suspendButton);
            });

            actionCell.appendChild(suspendButton);

        } else {
            actionCell.textContent = "No action available";
        }

        row.append(
            nameCell,
            emailCell,
            statusCell,
            trialCell,
            actionCell
        );

        usersList.appendChild(row);
    });
}


// 22. ADMIN: APPROVE USER

async function approveUser(userId, button) {
    if (!isAdminUser()) return;

    const confirmed = confirm(
        "Approve this account? Its 14-day free trial will start immediately."
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Approving...";

    try {
        const { error } = await supabaseClient.rpc(
            "admin_approve_user",
            {
                p_user_id: userId
            }
        );

        if (error) throw error;

        showMessage(
            adminMessage,
            "Account approved. The 14-day free trial has started."
        );

        await loadAdminUsers();

    } catch (error) {
        showMessage(adminMessage, error.message, true);

        button.disabled = false;
        button.textContent = "Approve";
    }
}


// 23. ADMIN: SUSPEND USER

async function suspendUser(userId, button) {
    if (!isAdminUser()) return;

    const confirmed = confirm(
        "Are you sure you want to suspend this account?"
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Suspending...";

    try {
        const { error } = await supabaseClient.rpc(
            "admin_suspend_user",
            {
                p_user_id: userId
            }
        );

        if (error) throw error;

        showMessage(
            adminMessage,
            "Account suspended successfully."
        );

        await loadAdminUsers();

    } catch (error) {
        showMessage(adminMessage, error.message, true);

        button.disabled = false;
        button.textContent = "Suspend";
    }
}


// 24. ADMIN: SUBSCRIPTION REQUESTS PANEL

async function loadAdminSubscriptions() {
    if (!isAdminUser()) return;

    let panel = document.getElementById("admin-subscriptions");

    if (!panel) {
        panel = createElement("section", "admin-subscriptions");

        panel.id = "admin-subscriptions";

        panel.style.marginTop = "30px";
        panel.style.padding = "20px";
        panel.style.border = "1px solid #e5e7eb";
        panel.style.borderRadius = "10px";
        panel.style.background = "#ffffff";

        adminSection.appendChild(panel);
    }

    panel.replaceChildren();

    const heading = createElement(
        "h2",
        "",
        "Subscription Payment Requests"
    );

    const explanation = createElement(
        "p",
        "",
        "Verify each payment in your MTN MoMo account before approving it."
    );

    const refreshButton = createElement(
        "button",
        "primary-button",
        "Refresh Requests"
    );

    refreshButton.type = "button";
    refreshButton.addEventListener("click", loadAdminSubscriptions);

    const message = createElement(
        "p",
        "admin-subscription-message"
    );

    message.id = "admin-subscription-message";

    const table = document.createElement("table");

    table.style.width = "100%";
    table.style.borderCollapse = "collapse";
    table.style.marginTop = "15px";

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    [
        "Plan",
        "Amount",
        "Payment Reference",
        "Status",
        "Date",
        "Actions"
    ].forEach(headingText => {
        const th = createElement("th", "", headingText);

        th.style.padding = "10px";
        th.style.textAlign = "left";
        th.style.borderBottom = "1px solid #ddd";

        headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);

    const tbody = document.createElement("tbody");
    tbody.id = "admin-subscription-list";

    table.append(thead, tbody);

    panel.append(
        heading,
        explanation,
        refreshButton,
        message,
        table
    );

    const loadingRow = document.createElement("tr");
    const loadingCell = createElement("td", "", "Loading requests...");

    loadingCell.colSpan = 6;
    loadingRow.appendChild(loadingCell);
    tbody.appendChild(loadingRow);

    const { data, error } = await supabaseClient
        .from("subscription_requests")
        .select("*")
        .order("submitted_at", { ascending: false });

    if (error) {
        tbody.replaceChildren();

        const row = document.createElement("tr");
        const cell = createElement("td", "", error.message);

        cell.colSpan = 6;
        row.appendChild(cell);
        tbody.appendChild(row);

        showMessage(message, error.message, true);

        return;
    }

    tbody.replaceChildren();

    if (!data || data.length === 0) {
        const row = document.createElement("tr");
        const cell = createElement("td", "", "No payment requests yet.");

        cell.colSpan = 6;
        row.appendChild(cell);
        tbody.appendChild(row);

        return;
    }

    data.forEach(request => {
        const row = document.createElement("tr");

        const planCell = createElement("td", "", request.plan);

        const amountCell = createElement(
            "td",
            "",
            formatMoney(request.amount_rwf, "RWF")
        );

        const referenceCell = createElement(
            "td",
            "",
            request.payment_reference
        );

        const statusCell = createElement("td", "", request.status);

        const dateCell = createElement(
            "td",
            "",
            formatDateTime(request.submitted_at)
        );

        const actionCell = document.createElement("td");

        if (request.status === "pending") {
            const approveButton = createElement(
                "button",
                "primary-button",
                "Approve"
            );

            approveButton.type = "button";

            approveButton.addEventListener("click", () => {
                approveSubscription(request.id, approveButton);
            });

            const rejectButton = createElement(
                "button",
                "delete-button",
                "Reject"
            );

            rejectButton.type = "button";
            rejectButton.style.marginLeft = "6px";

            rejectButton.addEventListener("click", () => {
                rejectSubscription(request.id, rejectButton);
            });

            actionCell.append(approveButton, rejectButton);

        } else {
            actionCell.textContent = "Reviewed";
        }

        [
            planCell,
            amountCell,
            referenceCell,
            statusCell,
            dateCell,
            actionCell
        ].forEach(cell => {
            cell.style.padding = "10px";
            cell.style.borderBottom = "1px solid #eee";
        });

        row.append(
            planCell,
            amountCell,
            referenceCell,
            statusCell,
            dateCell,
            actionCell
        );

        tbody.appendChild(row);
    });
}


// 25. ADMIN: APPROVE SUBSCRIPTION

async function approveSubscription(requestId, button) {
    if (!isAdminUser()) return;

    const confirmed = confirm(
        "Have you verified that this payment has arrived in your MTN MoMo account? Approve this subscription?"
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Approving...";

    try {
        const { error } = await supabaseClient.rpc(
            "admin_approve_subscription",
            {
                request_id: requestId
            }
        );

        if (error) throw error;

        alert("Subscription approved successfully.");

        await loadAdminSubscriptions();

    } catch (error) {
        alert("Could not approve subscription: " + error.message);

        button.disabled = false;
        button.textContent = "Approve";
    }
}


// 26. ADMIN: REJECT SUBSCRIPTION

async function rejectSubscription(requestId, button) {
    if (!isAdminUser()) return;

    const confirmed = confirm(
        "Are you sure you want to reject this payment request?"
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Rejecting...";

    try {
        const { error } = await supabaseClient.rpc(
            "admin_reject_subscription",
            {
                request_id: requestId
            }
        );

        if (error) throw error;

        alert("Payment request rejected.");

        await loadAdminSubscriptions();

    } catch (error) {
        alert("Could not reject payment request: " + error.message);

        button.disabled = false;
        button.textContent = "Reject";
    }
}


// 27. REFRESH ADMIN USERS

document.getElementById("refresh-users")
    .addEventListener("click", () => {
        if (isAdminUser()) {
            loadAdminUsers();
            loadAdminSubscriptions();
        }
    });


// 28. LOGOUT

async function logout() {
    if (signingOut) return;

    signingOut = true;

    stopAccessExpiryChecker();

    try {
        const { error } = await supabaseClient.auth.signOut();

        if (error) {
            alert("Could not sign out: " + error.message);
            return;
        }

        clearApplicationState();

        hideAllSections();

        authSection.hidden = false;

        loginForm.reset();
        signupForm.reset();
        transactionForm.reset();

        showLoginForm();

    } finally {
        signingOut = false;
    }
}


function clearApplicationState() {
    stopAccessExpiryChecker();

    currentUser = null;
    currentProfile = null;
    transactions = [];
    editingTransactionId = null;

    resetNotifications();

    if (transactionList) {
        transactionList.replaceChildren();
    }

    if (subscriptionPaymentContainer) {
        subscriptionPaymentContainer.replaceChildren();
    }

    if (adminSection) {
        const adminSubscriptions =
            document.getElementById("admin-subscriptions");

        if (adminSubscriptions) {
            adminSubscriptions.remove();
        }
    }
}


document.getElementById("logout-button")
    .addEventListener("click", logout);

document.getElementById("status-logout")
    .addEventListener("click", logout);


// 29. INITIALIZE APPLICATION

async function initializeApp() {
    dateInput.value = getToday();

    hideAllSections();
    resetNotifications();

    // Register the auth listener before retrieving the current session.
    // Do not await Supabase requests inside onAuthStateChange.

    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT") {
            setTimeout(() => {
                if (!signingOut) {
                    clearApplicationState();

                    hideAllSections();

                    authSection.hidden = false;

                    showLoginForm();
                }
            }, 0);
        }
    });

    const { data, error } =
        await supabaseClient.auth.getSession();

    if (error) {
        authSection.hidden = false;

        showMessage(
            authMessage,
            error.message,
            true
        );

        return;
    }

    if (data.session) {
        await loadUserDashboard(data.session.user);

    } else {
        authSection.hidden = false;
        showLoginForm();
    }
}


initializeApp();
