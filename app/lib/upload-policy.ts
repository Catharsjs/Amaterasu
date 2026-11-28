// Allow large uploads over slower connections, with extra time for the response.
export const mediaUploadBodyTimeoutMs = 5 * 60 * 1000;
export const mediaUploadRequestTimeoutMs = mediaUploadBodyTimeoutMs + 30 * 1000;
