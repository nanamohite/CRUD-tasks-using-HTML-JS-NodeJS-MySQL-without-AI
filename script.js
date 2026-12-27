async function ValidateForm(event) {
    event.preventDefault();

    const userData ={
        firstname:document.getElementById("firstName").value,
        lastname:document.getElementById("lastName").value,
        email:document.getElementById("emailId").value,
        password:document.getElementById("password").value
    }

    try {
        const response = await fetch("http://localhost:3000/register", {
            method:"POST",
            headers:{
                "Content-Type":"application/json"
            },
            body:JSON.stringify(userData)
        });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Registration failed");
        }

        console.log(result.message);
    } catch (error) {
        console.error("Registration request failed:", error);
    }
}

async function LoadUsers() {
    const status = document.getElementById("usersStatus");
    const tableBody = document.getElementById("usersTableBody");
    status.textContent = "Loading users...";
    tableBody.replaceChildren();

    try {
        const response = await fetch("http://localhost:3000/users");
        const users = await response.json();

        if (!response.ok) {
            throw new Error(users.message || "Could not load users");
        }

        if (users.length === 0) {
            status.textContent = "No users found.";
            return;
        }

        users.forEach((user) => {
            const row = document.createElement("tr");
            [user.firstname, user.lastname, user.email].forEach((value) => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });
            tableBody.appendChild(row);
        });

        status.textContent = `Loaded ${users.length} user(s).`;
    } catch (error) {
        console.error("User retrieval failed:", error);
        status.textContent = "Could not load users. Check that the server and database are running.";
    }
}

document.getElementById("loadUsersButton").addEventListener("click", LoadUsers);
