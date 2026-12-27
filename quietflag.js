
"use strict";

/* =========================================
   QUIET FLAG - COMPLETE FRONTEND JAVASCRIPT
   ========================================= */

(() => {
  /* 1. CONFIGURATION */

  const CONFIG = {
    storageKey: "quietFlagDemoData",
    sessionKey: "quietFlagDemoSession"
  };

  const $ = (selector) => document.querySelector(selector);

  const getData = () => {
    try {
      return JSON.parse(localStorage.getItem(CONFIG.storageKey)) || {
        users: [],
        complaints: [],
        counselling: [],
        posts: []
      };
    } catch (error) {
      console.error("Storage error:", error);
      return {
        users: [],
        complaints: [],
        counselling: [],
        posts: []
      };
    }
  };

  const saveData = (data) => {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(data));
  };

  const getSession = () => {
    try {
      return JSON.parse(sessionStorage.getItem(CONFIG.sessionKey));
    } catch {
      return null;
    }
  };

  let currentUser = getSession();

  /* 2. HELPER FUNCTIONS */

  const createId = (prefix) => {
    return prefix + "-" + Date.now() + "-" +
      Math.random().toString(36).slice(2, 8);
  };

  const showMessage = (message) => {
    let toast = $("#quietFlagToast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "quietFlagToast";
      toast.setAttribute("role", "status");

      Object.assign(toast.style, {
        position: "fixed",
        bottom: "25px",
        right: "25px",
        zIndex: "99999",
        padding: "14px 20px",
        background: "#222",
        color: "#fff",
        borderRadius: "8px",
        maxWidth: "320px",
        fontSize: "14px"
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.style.display = "block";

    clearTimeout(showMessage.timer);
    showMessage.timer = setTimeout(() => {
      toast.style.display = "none";
    }, 3500);
  };

  const getValue = (selector) => {
    return $(selector)?.value?.trim() || "";
  };

  const escapeHTML = (value) => {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  };

  const setText = (selector, value) => {
    const element = $(selector);
    if (element) element.textContent = value;
  };

  /* 3. REGISTRATION */

  function registerUser(name, email, password) {
    if (!name || !email || !password) {
      showMessage("Please fill in all registration fields.");
      return false;
    }

    if (password.length < 8) {
      showMessage("Password must contain at least 8 characters.");
      return false;
    }

    const data = getData();
    const normalizedEmail = email.toLowerCase();

    if (data.users.some(user => user.email === normalizedEmail)) {
      showMessage("This email is already registered.");
      return false;
    }

    const user = {
      id: createId("USER"),
      name,
      email: normalizedEmail,
      password,
      createdAt: new Date().toISOString()
    };

    data.users.push(user);
    saveData(data);

    showMessage("Registration successful. Please log in.");
    return true;
  }

  /* 4. LOGIN */

  function loginUser(email, password) {
    const data = getData();

    const user = data.users.find(item =>
      item.email === email.toLowerCase() &&
      item.password === password
    );

    if (!user) {
      showMessage("Invalid email or password.");
      return false;
    }

    currentUser = {
      id: user.id,
      name: user.name,
      email: user.email
    };

    sessionStorage.setItem(
      CONFIG.sessionKey,
      JSON.stringify(currentUser)
    );

    showMessage("Welcome to Quiet Flag, " + user.name + "!");

    updateDashboard();
    return true;
  }

  /* 5. LOGOUT */

  function logoutUser() {
    sessionStorage.removeItem(CONFIG.sessionKey);
    currentUser = null;

    showMessage("You have logged out successfully.");
    updateDashboard();
  }

  /* 6. COMPLAINT SUBMISSION */

  function submitComplaint(form) {
    const data = getData();
    const formData = new FormData(form);

    const description =
      formData.get("description") ||
      formData.get("complaint") ||
      getValue("#complaintDescription");

    const category =
      formData.get("category") ||
      getValue("#complaintCategory");

    if (!String(description || "").trim()) {
      showMessage("Please enter your complaint details.");
      return false;
    }

    const complaint = {
      id: createId("QF"),
      owner: currentUser?.id || null,
      category: String(category || "General"),
      description: String(description).trim(),
      status: "Received",
      anonymous: true,
      createdAt: new Date().toISOString()
    };

    data.complaints.push(complaint);
    saveData(data);

    showMessage("Complaint submitted. Reference: " + complaint.id);
    form.reset();
    updateDashboard();

    return complaint;
  }

  /* 7. COMPLAINT TRACKING */

  function trackComplaint(reference) {
    const data = getData();

    const complaint = data.complaints.find(item =>
      item.id.toLowerCase() === reference.toLowerCase()
    );

    const result = $("#trackingResult");

    if (!complaint) {
      if (result) {
        result.textContent = "No complaint found with this reference.";
      } else {
        showMessage("Complaint reference not found.");
      }
      return null;
    }

    if (result) {
      result.textContent =
        "Status: " + complaint.status +
        " | Category: " + complaint.category;
    } else {
      showMessage("Complaint status: " + complaint.status);
    }

    return complaint;
  }

  /* 8. COUNSELLING REQUEST */

  function submitCounselling(form) {
    const data = getData();

    const type = getValue("#cType");
    const date = getValue("#cDate");
    const time = getValue("#cTime");
    const note = getValue("#cNote");

    if (!type || !date || !time) {
      showMessage("Please complete all required counselling fields.");
      return false;
    }

    data.counselling.push({
      id: createId("COUNSEL"),
      owner: currentUser?.id || null,
      type,
      date,
      time,
      note,
      status: "Request received",
      createdAt: new Date().toISOString()
    });

    saveData(data);

    showMessage("Counselling request recorded successfully.");

    form.reset();
    updateDashboard();
    return true;
  }

  /* 9. COMMUNITY POSTS */

  function submitPost(form) {
    const data = getData();

    const content =
      getValue("#postContent") ||
      getValue("#communityPost");

    if (!content) {
      showMessage("Please write something before posting.");
      return false;
    }

    data.posts.push({
      id: createId("POST"),
      owner: currentUser?.id || null,
      content,
      createdAt: new Date().toISOString()
    });

    saveData(data);
    form.reset();

    renderPosts();
    showMessage("Your post has been added.");
    return true;
  }

  function renderPosts() {
    const container = $("#communityPosts");
    if (!container) return;

    const data = getData();

    container.innerHTML = data.posts.map(post => `
      <article class="community-post">
        <p>${escapeHTML(post.content)}</p>
        <small>${new Date(post.createdAt).toLocaleString()}</small>
      </article>
    `).join("");
  }

  /* 10. DASHBOARD */

  function updateDashboard() {
    const data = getData();

    const userComplaints = currentUser
      ? data.complaints.filter(item => item.owner === currentUser.id)
      : [];

    const userRequests = currentUser
      ? data.counselling.filter(item => item.owner === currentUser.id)
      : [];

    setText("#userName", currentUser?.name || "Guest");
    setText("#totalComplaints", userComplaints.length);
    setText("#totalCounselling", userRequests.length);

    const greeting = $("#welcomeMessage");

    if (greeting) {
      greeting.textContent = currentUser
        ? "Welcome, " + currentUser.name
        : "Welcome to Quiet Flag";
    }

    renderPosts();
  }

  /* 11. SIMPLE CHATBOT */

  function getBotResponse(message) {
    const text = message.toLowerCase();

    if (text.includes("complaint")) {
      return "You can submit a complaint through the complaint section of Quiet Flag.";
    }

    if (text.includes("anonymous")) {
      return "Anonymous reporting is intended to protect your identity. Do not include identifying details in your message.";
    }

    if (text.includes("counselling")) {
      return "You can request counselling through our counselling section.";
    }

    if (text.includes("track")) {
      return "Use your complaint reference number in the complaint tracking section.";
    }

    if (text.includes("help") || text.includes("support")) {
      return "You can use the complaint, counselling and support sections for assistance.";
    }

    return "Thank you for reaching out. Please explore the relevant Quiet Flag section for assistance.";
  }

  function handleChat() {
    const input = $("#chatInput");
    const container = $("#chatMessages");

    if (!input || !container) {
      showMessage("Chat interface is not available on this page.");
      return;
    }

    const message = input.value.trim();
    if (!message) return;

    const userMessage = document.createElement("p");
    userMessage.textContent = "You: " + message;

    const botMessage = document.createElement("p");
    botMessage.textContent = "Quiet Flag: " + getBotResponse(message);

    container.append(userMessage, botMessage);
    input.value = "";
  }

  /* 12. FORM EVENT HANDLERS */

  document.addEventListener("submit", (event) => {
    const form = event.target;

    if (!(form instanceof HTMLFormElement)) return;

    switch (form.id) {
      case "registerForm": {
        event.preventDefault();

        const name =
          getValue("#registerName") ||
          getValue("#regName");

        const email =
          getValue("#registerEmail") ||
          getValue("#regEmail");

        const password =
          getValue("#registerPassword") ||
          getValue("#regPassword");

        registerUser(name, email, password);
        break;
      }

      case "loginForm": {
        event.preventDefault();

        const email =
          getValue("#loginEmail") ||
          getValue("#email");

        const password =
          getValue("#loginPassword") ||
          getValue("#password");

        loginUser(email, password);
        break;
      }

      case "complaintForm":
      case "reportForm":
        event.preventDefault();
        submitComplaint(form);
        break;

      case "counselForm":
        event.preventDefault();
        submitCounselling(form);
        break;

      case "communityForm":
      case "postForm":
        event.preventDefault();
        submitPost(form);
        break;
    }
  });

  /* 13. BUTTON EVENT HANDLERS */

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;

    switch (action) {
      case "logout":
        logoutUser();
        break;

      case "chat":
        handleChat();
        break;

      case "track":
        trackComplaint(getValue("#trackingReference"));
        break;

      case "refresh-dashboard":
        updateDashboard();
        showMessage("Dashboard updated.");
        break;
    }
  });

  /* 14. CHAT ENTER KEY */

  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      event.target.matches("#chatInput")
    ) {
      event.preventDefault();
      handleChat();
    }
  });

  /* 15. INITIALIZATION */

  function initializeQuietFlag() {
    updateDashboard();
    renderPosts();

    console.log("Quiet Flag JavaScript initialized successfully.");
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initializeQuietFlag,
      { once: true }
    );
  } else {
    initializeQuietFlag();
  }

/* ==========================================
   QUIET FLAG - FRONTEND BACKEND CONNECTION
   ========================================== */

// 1. Backend server address
const API_BASE_URL = "http://localhost:5000";

// 2. Reusable API connection function
async function connectToBackend(endpoint, options = {}) {

    const headers = { ...options.headers };

    // Add JSON content type unless uploading files
    if (!(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    // Attach authentication token when available
    const token = sessionStorage.getItem("quietFlagToken");

    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    try {
        const response = await fetch(
            `${API_BASE_URL}${endpoint}`,
            {
                ...options,
                headers: headers
            }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(
                result.message || result.error || "Backend request failed"
            );
        }

        return result;

    } catch (error) {
        console.error("Quiet Flag API Error:", error.message);
        throw error;
    }
}

// 3. Check backend connection
async function checkQuietFlagBackend() {

    try {

        const response = await connectToBackend("/api/health");

        console.log("SUCCESS: Quiet Flag frontend connected to backend!");

        console.log("Server Response:", response);

    } catch (error) {

        console.error("ERROR: Backend connection failed!");

        console.error(error.message);

    }
}

// 4. Automatically test connection when page loads
document.addEventListener("DOMContentLoaded", function () {

    checkQuietFlagBackend();

});

})();
