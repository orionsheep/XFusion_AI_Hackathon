const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: options.body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.json();
}

export const api = {
  dashboard: () => request("/api/dashboard"),
  documents: () => request("/api/documents"),
  insights: () => request("/api/insights"),
  models: () => request("/api/models"),
  loadSample: (limit = 5) => request(`/api/documents/load-sample?limit=${limit}`, { method: "POST" }),
  uploadDocument: (file) => {
    const form = new FormData();
    form.append("file", file);
    return request("/api/documents/upload", { method: "POST", body: form });
  },
  deleteDocument: (id) => request(`/api/documents/${id}`, { method: "DELETE" }),
  search: (query, limit = 5) => request("/api/search", { method: "POST", body: JSON.stringify({ query, limit }) }),
  ask: (task) => request("/api/qa", { method: "POST", body: JSON.stringify(task) }),
  fillBenchmark: (payload) => request("/api/benchmark/fill", { method: "POST", body: JSON.stringify(payload) }),
  startBenchmarkJob: (payload) => request("/api/benchmark/jobs", { method: "POST", body: JSON.stringify(payload) }),
  benchmarkJob: (id) => request(`/api/benchmark/jobs/${id}`),
  runSampleBenchmark: (limit = 20, useLlm = false) => request(`/api/benchmark/run-sample?limit=${limit}&use_llm=${useLlm}`, { method: "POST" }),
};
