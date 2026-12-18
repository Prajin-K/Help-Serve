const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export async function apiRequest(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadToPresignedS3(token, purpose, file) {
  if (!file) return '';
  const presign = await apiRequest('/api/uploads/presign', {
    method: 'POST',
    token,
    body: { purpose, filename: file.name || `${purpose}.jpg`, content_type: file.type || 'image/jpeg' },
  });
  if (presign.upload_url) {
    const putRes = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'image/jpeg' },
      body: file,
    });
    if (!putRes.ok) {
      throw new Error('Failed to upload image directly to S3.');
    }
  }
  return presign.s3_key;
}
