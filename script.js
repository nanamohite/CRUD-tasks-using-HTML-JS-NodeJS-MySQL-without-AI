const apiBaseUrl =
  window.location.port === "5500"
    ? `${window.location.protocol}//${window.location.hostname}:3000`
    : "";
const usersEndpoint = `${apiBaseUrl}/api/users`;
const registerForm = document.getElementById("registerForm");
const editForm = document.getElementById("editForm");
const editDialog = document.getElementById("editDialog");
const tableBody = document.getElementById("usersTableBody");
const directoryStatus = document.getElementById("directoryStatus");
const formStatus = document.getElementById("formStatus");
const editStatus = document.getElementById("editStatus");
const emptyState = document.getElementById("emptyState");
const memberCount = document.getElementById("memberCount");

function setPasswordVisibility(input, toggle, isVisible) {
  input.type = isVisible ? "text" : "password";
  toggle.setAttribute("aria-pressed", String(isVisible));
  toggle.setAttribute("aria-label", isVisible ? "Hide password" : "Show password");
}

document.querySelectorAll(".password-toggle").forEach((toggle) => {
  const input = document.getElementById(toggle.getAttribute("aria-controls"));
  toggle.addEventListener("click", () => {
    setPasswordVisibility(input, toggle, input.type === "password");
  });
});

async function requestJson(url, options) {
  if (window.location.protocol === "file:") {
    throw new Error(
      "Open this app at http://localhost:3000/ after running node server.js; the APIs do not work from a file URL.",
    );
  }

  const response = await fetch(url, options);
  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response. Please try again.");
  }

  if (!response.ok) {
    throw new Error(result.message || "The request could not be completed.");
  }
  return result;
}

function showStatus(element, message, isError) {
  element.textContent = message;
  element.classList.toggle("status-error", Boolean(isError));
  element.classList.toggle("status-success", Boolean(message) && !isError);
}

function validateForm(form, statusElement) {
  if (!form.checkValidity()) {
    form.reportValidity();
    return false;
  }

  const fields = new FormData(form);
  if (!String(fields.get("firstname")).trim() || !String(fields.get("lastname")).trim()) {
    showStatus(statusElement, "First and last names cannot be blank.", true);
    return false;
  }
  return true;
}

function formUserData(form) {
  const fields = new FormData(form);
  return {
    firstname: String(fields.get("firstname")).trim(),
    lastname: String(fields.get("lastname")).trim(),
    email: String(fields.get("email")).trim(),
    password: String(fields.get("password") || ""),
  };
}

function createCell(value, className) {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = value;
  return cell;
}

function renderUsers(users) {
  tableBody.replaceChildren();
  memberCount.textContent = String(users.length);
  emptyState.hidden = users.length > 0;

  users.forEach((user) => {
    const row = document.createElement("tr");
    row.append(
      createCell(user.firstname, "name-cell"),
      createCell(user.lastname, "name-cell"),
      createCell(user.email, "email-cell"),
    );

    const actions = document.createElement("td");
    actions.className = "row-actions";
    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "text-button";
    editButton.textContent = "Edit";
    editButton.addEventListener("click", () => openEditDialog(user));

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "text-button text-button-danger";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => deleteUser(user));
    actions.append(editButton, deleteButton);
    row.append(actions);
    tableBody.append(row);
  });
}

async function loadUsers() {
  directoryStatus.textContent = "Loading members…";
  directoryStatus.classList.remove("status-error");
  try {
    const result = await requestJson(usersEndpoint);
    renderUsers(result.data);
    directoryStatus.textContent = result.data.length
      ? `${result.data.length} ${result.data.length === 1 ? "member" : "members"} in your directory`
      : "";
  } catch (error) {
    directoryStatus.textContent = error.message;
    directoryStatus.classList.add("status-error");
  }
}

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showStatus(formStatus, "", false);
  if (!validateForm(registerForm, formStatus)) return;

  const submitButton = registerForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const result = await requestJson(usersEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formUserData(registerForm)),
    });
    registerForm.reset();
    setPasswordVisibility(
      registerForm.elements.password,
      document.getElementById("passwordToggle"),
      false,
    );
    showStatus(formStatus, result.message, false);
    await loadUsers();
  } catch (error) {
    showStatus(formStatus, error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

function openEditDialog(user) {
  editForm.elements.id.value = user.id;
  editForm.elements.firstname.value = user.firstname;
  editForm.elements.lastname.value = user.lastname;
  editForm.elements.email.value = user.email;
  editForm.elements.password.value = "";
  setPasswordVisibility(
    editForm.elements.password,
    document.getElementById("editPasswordToggle"),
    false,
  );
  showStatus(editStatus, "", false);
  editDialog.showModal();
  editForm.elements.firstname.focus();
}

editForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showStatus(editStatus, "", false);
  if (!validateForm(editForm, editStatus)) return;

  const userId = editForm.elements.id.value;
  const submitButton = editForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    const result = await requestJson(`${usersEndpoint}/${encodeURIComponent(userId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formUserData(editForm)),
    });
    editDialog.close();
    showStatus(formStatus, result.message, false);
    await loadUsers();
  } catch (error) {
    showStatus(editStatus, error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

async function deleteUser(user) {
  const displayName = `${user.firstname} ${user.lastname}`;
  if (!window.confirm(`Remove ${displayName} from the directory? This cannot be undone.`)) return;

  directoryStatus.textContent = `Removing ${displayName}…`;
  try {
    const result = await requestJson(`${usersEndpoint}/${encodeURIComponent(user.id)}`, {
      method: "DELETE",
    });
    showStatus(formStatus, result.message, false);
    await loadUsers();
  } catch (error) {
    directoryStatus.textContent = error.message;
    directoryStatus.classList.add("status-error");
  }
}

document.getElementById("refreshButton").addEventListener("click", loadUsers);
document.getElementById("closeEditButton").addEventListener("click", () => editDialog.close());
document.getElementById("cancelEditButton").addEventListener("click", () => editDialog.close());
editDialog.addEventListener("click", (event) => {
  if (event.target === editDialog) editDialog.close();
});

loadUsers();