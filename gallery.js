import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./gallery-config.js";

const gallery = document.getElementById("gallery");
const uploadForm = document.getElementById("upload-form");
const loginForm = document.getElementById("admin-login-form");
const logoutButton = document.getElementById("admin-logout");
const statusMessage = document.getElementById("gallery-status");
const fileInput = document.getElementById("upload-image");
const maxImageBytes = 5 * 1024 * 1024;
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const supabaseUrl = SUPABASE_URL.replace(/\/$/, "");
const isConfigured = Boolean(
    supabaseUrl.startsWith("https://")
    && !supabaseUrl.includes("YOUR_PROJECT_ID")
    && SUPABASE_ANON_KEY
    && !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")
);

const defaultImages = [
    {
        src: "https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?auto=format&fit=crop&w=600&q=80",
        caption: "Technician repairing a laptop"
    },
    {
        src: "https://images.unsplash.com/photo-1588508065123-287b28e013da?auto=format&fit=crop&w=600&q=80",
        caption: "Laptop screen repair"
    },
    {
        src: "https://images.unsplash.com/photo-1591799264318-7e6ef8ddb7ea?auto=format&fit=crop&w=600&q=80",
        caption: "Computer motherboard repair"
    },
    {
        src: "https://images.unsplash.com/photo-1629239828552-3d76e465f24f?auto=format&fit=crop&w=600&q=80",
        caption: "Computer repair tools"
    },
    {
        src: "https://images.unsplash.com/photo-1587202372775-e229f172b9d7?auto=format&fit=crop&w=600&q=80",
        caption: "Desktop computer"
    },
    {
        src: "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=600&q=80",
        caption: "CCTV security camera"
    },
    {
        src: "https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?auto=format&fit=crop&w=600&q=80",
        caption: "Printer"
    }
];

let accessToken = null;
let isAdmin = false;

function setStatus(message) {
    statusMessage.textContent = message;
}

function showResponseError(data, status) {
    return data?.message || data?.msg || data?.error_description || `Request failed (${status}).`;
}

async function request(path, { method = "GET", body, token, headers = {} } = {}) {
    const requestHeaders = {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token || accessToken || SUPABASE_ANON_KEY}`,
        ...headers
    };
    const options = { method, headers: requestHeaders };

    if (body instanceof File) {
        options.body = body;
        requestHeaders["Content-Type"] = body.type;
    } else if (body !== undefined) {
        options.body = JSON.stringify(body);
        requestHeaders["Content-Type"] = "application/json";
    }

    const response = await fetch(`${supabaseUrl}${path}`, options);
    const responseText = await response.text();
    let data = null;

    if (responseText) {
        try {
            data = JSON.parse(responseText);
        } catch {
            data = { message: responseText };
        }
    }

    if (!response.ok) {
        throw new Error(showResponseError(data, response.status));
    }

    return data;
}

function encodedPath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
}

function publicImageUrl(path) {
    return `${supabaseUrl}/storage/v1/object/public/gallery/${encodedPath(path)}`;
}

async function uploadImage(file) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${crypto.randomUUID()}-${safeName}`;
    await request(`/storage/v1/object/gallery/${encodedPath(path)}`, {
        method: "POST",
        body: file,
        headers: { "x-upsert": "false" },
        token: SUPABASE_ANON_KEY
    });
    return path;
}

async function removeImage(path) {
    return request("/storage/v1/object/gallery", {
        method: "DELETE",
        body: { prefixes: [path] }
    });
}

async function removeNewImageIfNeeded(path) {
    try {
        await removeImage(path);
    } catch (error) {
        console.error("Could not clean up an unused gallery upload.", error);
    }
}

function appendImage(image, uploaded) {
    const card = document.createElement("article");
    card.className = "gallery-item";
    const photo = document.createElement("img");
    photo.src = uploaded ? publicImageUrl(image.object_path) : image.src;
    photo.alt = image.caption || "Gallery photo";
    photo.loading = "lazy";
    card.appendChild(photo);

    if (image.caption) {
        const caption = document.createElement("p");
        caption.textContent = image.caption;
        card.appendChild(caption);
    }

    if (isAdmin && uploaded) {
        const actions = document.createElement("div");
        actions.className = "gallery-actions";
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "Edit";
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.textContent = "Delete";
        actions.append(editButton, deleteButton);
        card.appendChild(actions);

        const editForm = document.createElement("form");
        editForm.className = "edit-form";
        editForm.hidden = true;
        const captionInput = document.createElement("input");
        captionInput.type = "text";
        captionInput.maxLength = 160;
        captionInput.value = image.caption || "";
        captionInput.setAttribute("aria-label", "Photo caption");
        const replacementInput = document.createElement("input");
        replacementInput.type = "file";
        replacementInput.accept = [...allowedImageTypes].join(",");
        replacementInput.setAttribute("aria-label", "Replace photo (optional)");
        const saveButton = document.createElement("button");
        saveButton.type = "submit";
        saveButton.textContent = "Save changes";
        const cancelButton = document.createElement("button");
        cancelButton.type = "button";
        cancelButton.textContent = "Cancel";
        editForm.append(captionInput, replacementInput, saveButton, cancelButton);
        card.appendChild(editForm);

        editButton.addEventListener("click", () => {
            editForm.hidden = !editForm.hidden;
        });
        cancelButton.addEventListener("click", () => {
            editForm.hidden = true;
        });
        editForm.addEventListener("submit", async event => {
            event.preventDefault();
            saveButton.disabled = true;
            try {
                let objectPath = image.object_path;
                const replacement = replacementInput.files[0];
                if (replacement) {
                    validateImage(replacement);
                    objectPath = await uploadImage(replacement);
                }

                try {
                    await request(`/rest/v1/gallery_images?id=eq.${encodeURIComponent(image.id)}`, {
                        method: "PATCH",
                        body: { caption: captionInput.value.trim(), object_path: objectPath },
                        headers: { Prefer: "return=minimal" }
                    });
                } catch (error) {
                    if (objectPath !== image.object_path) {
                        await removeNewImageIfNeeded(objectPath);
                    }
                    throw error;
                }

                let oldImageCleanupFailed = false;
                if (objectPath !== image.object_path) {
                    try {
                        await removeImage(image.object_path);
                    } catch (error) {
                        console.error("Photo was updated, but its previous file could not be removed.", error);
                        oldImageCleanupFailed = true;
                    }
                }
                setStatus(oldImageCleanupFailed
                    ? "Photo updated, but the previous image file could not be removed."
                    : "Photo updated.");
                await loadGallery();
            } catch (error) {
                setStatus(`Could not update photo: ${error.message}`);
            } finally {
                saveButton.disabled = false;
            }
        });

        deleteButton.addEventListener("click", async () => {
            if (!window.confirm("Delete this photo from the gallery?")) {
                return;
            }

            deleteButton.disabled = true;
            try {
                await request(`/rest/v1/gallery_images?id=eq.${encodeURIComponent(image.id)}`, {
                    method: "DELETE"
                });
                let fileCleanupFailed = false;
                try {
                    await removeImage(image.object_path);
                } catch (error) {
                    console.error("Photo was removed from the gallery, but its file could not be deleted.", error);
                    fileCleanupFailed = true;
                }
                setStatus(fileCleanupFailed
                    ? "Photo removed from the gallery, but its stored file could not be deleted."
                    : "Photo deleted.");
                await loadGallery();
            } catch (error) {
                setStatus(`Could not delete photo: ${error.message}`);
                deleteButton.disabled = false;
            }
        });
    }

    gallery.appendChild(card);
}

function renderGallery(uploadedImages) {
    gallery.replaceChildren();
    defaultImages.forEach(image => appendImage(image, false));
    uploadedImages.forEach(image => appendImage(image, true));
}

async function loadGallery() {
    let uploadedImages = [];
    if (isConfigured) {
        try {
            uploadedImages = await request(
                "/rest/v1/gallery_images?select=id,object_path,caption,created_at&order=created_at.desc",
                { token: isAdmin ? accessToken : SUPABASE_ANON_KEY }
            );
        } catch (error) {
            renderGallery(uploadedImages);
            setStatus(`Could not load shared photos: ${error.message}`);
            return;
        }
    }

    renderGallery(uploadedImages);
}

function validateImage(file) {
    if (!allowedImageTypes.has(file.type)) {
        throw new Error("Choose a JPEG, PNG, WebP, or GIF image.");
    }
    if (file.size > maxImageBytes) {
        throw new Error("Images must be 5 MB or smaller.");
    }
}

uploadForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!isConfigured) {
        setStatus("Gallery uploads are not configured yet.");
        return;
    }

    const file = fileInput.files[0];
    try {
        validateImage(file);
        const caption = document.getElementById("upload-caption").value.trim();
        const objectPath = await uploadImage(file);
        try {
            await request("/rest/v1/gallery_images", {
                method: "POST",
                body: { object_path: objectPath, caption },
                headers: { Prefer: "return=minimal" },
                token: SUPABASE_ANON_KEY
            });
        } catch (error) {
            await removeNewImageIfNeeded(objectPath);
            throw error;
        }

        uploadForm.reset();
        setStatus("Your photo is now in the gallery.");
        await loadGallery();
    } catch (error) {
        setStatus(`Could not upload photo: ${error.message}`);
    }
});

loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!isConfigured) {
        setStatus("Gallery admin sign-in is not configured yet.");
        return;
    }

    const formData = new FormData(loginForm);
    const submitButton = loginForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    try {
        const result = await request("/auth/v1/token?grant_type=password", {
            method: "POST",
            body: {
                email: formData.get("email"),
                password: formData.get("password")
            },
            token: SUPABASE_ANON_KEY
        });
        if (!result.access_token || !result.user?.id) {
            throw new Error("Supabase returned an incomplete admin session.");
        }
        accessToken = result.access_token;
        const admins = await request(
            `/rest/v1/gallery_admins?select=user_id&user_id=eq.${encodeURIComponent(result.user.id)}&limit=1`,
            { token: accessToken }
        );
        if (!admins.length) {
            await request("/auth/v1/logout", { method: "POST", token: accessToken });
            accessToken = null;
            throw new Error("This account is not an authorized gallery admin.");
        }

        isAdmin = true;
        loginForm.hidden = true;
        logoutButton.hidden = false;
        loginForm.reset();
        setStatus("Admin signed in. You can now edit or delete uploaded photos.");
        await loadGallery();
    } catch (error) {
        accessToken = null;
        isAdmin = false;
        setStatus(`Admin sign-in failed: ${error.message}`);
    } finally {
        submitButton.disabled = false;
    }
});

logoutButton.addEventListener("click", async () => {
    try {
        await request("/auth/v1/logout", { method: "POST", token: accessToken });
        setStatus("Admin signed out.");
    } catch (error) {
        setStatus(`Signed out locally; server sign-out failed: ${error.message}`);
    } finally {
        accessToken = null;
        isAdmin = false;
        loginForm.hidden = false;
        logoutButton.hidden = true;
        await loadGallery();
    }
});

if (!isConfigured) {
    setStatus("Gallery uploads need Supabase setup. Existing photos are still shown.");
}
loadGallery();
