const API_BASE = "/api";

export function getToken() {
  return localStorage.getItem("finchain_token");
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem("finchain_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getStoredCredential() {
  try {
    const raw = localStorage.getItem("finchain_credential");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession({ token, user, credential }) {
  if (token) localStorage.setItem("finchain_token", token);
  if (user) localStorage.setItem("finchain_user", JSON.stringify(user));
  if (credential) {
    localStorage.setItem("finchain_credential", JSON.stringify(credential));
  }
}

export function clearAuthSession() {
  localStorage.removeItem("finchain_token");
  localStorage.removeItem("finchain_user");
  localStorage.removeItem("finchain_credential");
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    const message =
      (typeof data === "object" && (data.error || data.detail || data.message)) ||
      `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

export function formatINR(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function shortenHash(hash, prefix = 10, suffix = 8) {
  if (!hash || hash.length <= prefix + suffix + 3) return hash || "—";
  return `${hash.slice(0, prefix)}...${hash.slice(-suffix)}`;
}
