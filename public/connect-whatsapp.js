const CONFIG_ID = "2153460132259021";

document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("connectBtn");
    const pinSection = document.getElementById("pinSection");
    const phonePin = document.getElementById("phonePin");
    const submitPinButton = document.getElementById("submitPinBtn");
    const cancelPinButton = document.getElementById("cancelPinBtn");
    const registerExistingButton = document.getElementById("registerExistingBtn");
    const disconnectWhatsAppButton = document.getElementById("disconnectWhatsAppBtn");
    const registeredNumberSection = document.getElementById("registeredNumberSection");
    const connectedNumberInfo = document.getElementById("connectedNumberInfo");
    const registrationMessage = document.getElementById("registrationMessage");
    const followUpTemplateSection = document.getElementById("followUpTemplateSection");
    const followUpTemplateForm = document.getElementById("followUpTemplateForm");
    const followUpTemplateName = document.getElementById("followUpTemplateName");
    const followUpTemplateLanguage = document.getElementById("followUpTemplateLanguage");
    const saveFollowUpTemplateButton = document.getElementById("saveFollowUpTemplateBtn");
    const followUpTemplateMessage = document.getElementById("followUpTemplateMessage");
    if (
        !button ||
        !pinSection ||
        !phonePin ||
        !submitPinButton ||
        !cancelPinButton ||
        !registerExistingButton ||
        !disconnectWhatsAppButton ||
        !registeredNumberSection ||
        !connectedNumberInfo ||
        !registrationMessage ||
        !followUpTemplateSection ||
        !followUpTemplateForm ||
        !followUpTemplateName ||
        !followUpTemplateLanguage ||
        !saveFollowUpTemplateButton ||
        !followUpTemplateMessage
    ) {
        console.error("WhatsApp connection form is incomplete.");
        return;
    }

    let authorizationCode = null;
    let signupData = null;
    let submitting = false;
    let waitTimer = null;
    let registrationMode = null;

    function showPinForm(mode) {
        registrationMode = mode;
        pinSection.hidden = false;
        phonePin.value = "";
        registrationMessage.textContent = "";
        phonePin.focus();
    }

    function resetButton() {
        button.disabled = false;
        button.innerText = "Connect with Facebook";
        authorizationCode = null;
        signupData = null;
        submitting = false;
        registrationMode = null;
        pinSection.hidden = true;
        phonePin.value = "";
        if (waitTimer) {
            clearTimeout(waitTimer);
            waitTimer = null;
        }
    }

    function submitSignup() {
        if (submitting || !authorizationCode || !signupData) {
            return;
        }

        const wabaId = signupData.waba_id ||
            (Array.isArray(signupData.waba_ids) ? signupData.waba_ids[0] : "");
        const phoneNumberId = signupData.phone_number_id;

        if (!wabaId || !phoneNumberId) {
            return;
        }

        submitting = true;
        if (waitTimer) {
            clearTimeout(waitTimer);
            waitTimer = null;
        }
        showPinForm("signup");
    }

    async function submitRegistration() {
        const pin = phonePin.value.trim();
        if (!/^\d{6}$/.test(pin)) {
            registrationMessage.textContent = "Enter a valid six-digit WhatsApp Business PIN.";
            phonePin.focus();
            return;
        }
        if (!registrationMode || (registrationMode === "signup" && (!authorizationCode || !signupData))) {
            registrationMessage.textContent = "Reconnect WhatsApp with Facebook, then try again.";
            return;
        }

        submitPinButton.disabled = true;
        submitPinButton.innerText = "Registering...";
        registrationMessage.textContent = "";
        try {
            const token = localStorage.getItem("token");
            const signup = registrationMode === "signup";
            const response = await fetch(
                signup ? "/api/meta/exchange-code" : "/api/meta/register-phone",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        ...(token ? { Authorization: `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify(signup
                        ? {
                            code: authorizationCode,
                            wabaId: String(
                                signupData.waba_id ||
                                (Array.isArray(signupData.waba_ids) ? signupData.waba_ids[0] : "")
                            ),
                            phoneNumberId: String(signupData.phone_number_id),
                            pin,
                            businessId: signupData.business_id
                                ? String(signupData.business_id)
                                : ""
                        }
                        : { pin })
                }
            );
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || "WhatsApp phone registration failed.");
            }

            if (signup) {
                alert(
                    `WhatsApp connected!\n\n` +
                    `${result.data?.displayName || ""}\n` +
                    `${result.data?.phoneNumber || ""}`
                );
                window.location.href = "/index.html";
                return;
            }

            registrationMessage.textContent =
                "Phone registered with Meta. Return to Growble and retry the follow-up.";
            pinSection.hidden = true;
            registrationMode = null;
        } catch (error) {
            registrationMessage.textContent = error.message || "WhatsApp phone registration failed.";
            phonePin.value = "";
            phonePin.focus();
        } finally {
            submitPinButton.disabled = false;
            submitPinButton.innerText = "Register number";
        }
    }

    async function loadFollowUpTemplate() {
        followUpTemplateSection.hidden = false;
        try {
            const token = localStorage.getItem("token");
            const response = await fetch("/api/meta/follow-up-template", {
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.message || "Could not load approved template settings.");
            }

            followUpTemplateName.value = result.templateName || "";
            followUpTemplateLanguage.value = result.language || "en_US";
            followUpTemplateName.disabled = !result.canEdit;
            followUpTemplateLanguage.disabled = !result.canEdit;
            saveFollowUpTemplateButton.hidden = !result.canEdit;
            if (!result.canEdit) {
                followUpTemplateMessage.textContent =
                    "Ask the workspace owner to configure the approved follow-up template.";
            }
        } catch (error) {
            console.error("Could not load follow-up template settings:", error);
            followUpTemplateMessage.textContent =
                error.message || "Could not load approved template settings.";
        }
    }

    async function saveFollowUpTemplate(event) {
        event.preventDefault();
        saveFollowUpTemplateButton.disabled = true;
        saveFollowUpTemplateButton.textContent = "Saving...";
        followUpTemplateMessage.textContent = "";
        try {
            const token = localStorage.getItem("token");
            const response = await fetch("/api/meta/follow-up-template", {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    name: followUpTemplateName.value.trim(),
                    language: followUpTemplateLanguage.value.trim()
                })
            });
            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.message || "Could not save approved template settings.");
            }
            followUpTemplateMessage.textContent = result.message;
        } catch (error) {
            console.error("Could not save follow-up template settings:", error);
            followUpTemplateMessage.textContent =
                error.message || "Could not save approved template settings.";
        } finally {
            saveFollowUpTemplateButton.disabled = false;
            saveFollowUpTemplateButton.textContent = "Save approved template";
        }
    }

    async function showExistingConnection() {
        const token = localStorage.getItem("token");
        if (!token) {
            return;
        }
        try {
            const response = await fetch("/api/meta/status", {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (!response.ok) {
                return;
            }
            const result = await response.json();
            if (result.connected) {
                connectedNumberInfo.textContent = result.whatsapp?.phoneNumber
                    ? `Connected number: ${result.whatsapp.phoneNumber}`
                    : "A WhatsApp number is already connected.";
                registeredNumberSection.hidden = false;
                button.hidden = true;
                await loadFollowUpTemplate();
            }
        } catch (error) {
            console.error("Could not check WhatsApp connection status:", error);
        }
    }

    async function disconnectWhatsApp() {
        const confirmed = window.confirm(
            "Disconnect this WhatsApp account from Growble? Growble will stop sending and processing messages for this number. Your number will remain in Meta."
        );
        if (!confirmed) {
            return;
        }

        disconnectWhatsAppButton.disabled = true;
        disconnectWhatsAppButton.textContent = "Disconnecting...";
        registrationMessage.textContent = "";
        try {
            const token = localStorage.getItem("token");
            const response = await fetch("/api/meta/disconnect", {
                method: "DELETE",
                headers: token ? { Authorization: `Bearer ${token}` } : {}
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.success) {
                throw new Error(result.message || "Could not disconnect WhatsApp from Growble.");
            }

            registeredNumberSection.hidden = true;
            pinSection.hidden = true;
            phonePin.value = "";
            registrationMode = null;
            button.hidden = false;
            registrationMessage.textContent = result.message;
        } catch (error) {
            console.error("WhatsApp disconnection failed:", error);
            registrationMessage.textContent = error.message || "Could not disconnect WhatsApp from Growble.";
        } finally {
            disconnectWhatsAppButton.disabled = false;
            disconnectWhatsAppButton.textContent = "Disconnect from Growble";
        }
    }

    submitPinButton.addEventListener("click", submitRegistration);
    followUpTemplateForm.addEventListener("submit", saveFollowUpTemplate);
    phonePin.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            submitRegistration();
        }
    });
    cancelPinButton.addEventListener("click", resetButton);
    registerExistingButton.addEventListener("click", () => showPinForm("existing"));
    disconnectWhatsAppButton.addEventListener("click", disconnectWhatsApp);

    window.addEventListener("message", (event) => {
        let host;
        try {
            host = new URL(event.origin).hostname;
        } catch (error) {
            return;
        }

        if (host !== "facebook.com" && !host.endsWith(".facebook.com")) {
            return;
        }

        let message = event.data;
        if (typeof message === "string") {
            try {
                message = JSON.parse(message);
            } catch (error) {
                return;
            }
        }

        if (message?.type !== "WA_EMBEDDED_SIGNUP" || !message.data) {
            return;
        }

        signupData = message.data;
        submitSignup();
    });

    button.addEventListener("click", () => {
        if (typeof FB === "undefined") {
            alert("Facebook SDK is not loaded. Please refresh the page.");
            return;
        }

        authorizationCode = null;
        signupData = null;
        submitting = false;
        button.disabled = true;
        button.innerText = "Connecting...";

        FB.login((response) => {
            const code = response.authResponse?.code;
            if (!code) {
                resetButton();
                return;
            }

            authorizationCode = code;
            if (!signupData) {
                waitTimer = setTimeout(() => {
                    if (!submitting) {
                        alert(
                            "Could not read the WhatsApp account details from Meta. " +
                            "Check the Embedded Signup configuration and allowed domain."
                        );
                        resetButton();
                    }
                }, 15000);
            }
            submitSignup();
        }, {
            config_id: CONFIG_ID,
            response_type: "code",
            override_default_response_type: true,
            extras: {
                feature: "whatsapp_embedded_signup",
                sessionInfoVersion: 3,
                version: "v4"
            }
        });
    });

    showExistingConnection();
});
