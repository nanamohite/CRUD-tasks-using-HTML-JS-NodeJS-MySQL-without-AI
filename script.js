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
