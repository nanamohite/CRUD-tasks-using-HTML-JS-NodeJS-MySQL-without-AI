const express=require("express");
const mysql=require("mysql2");
const cors=require("cors")

const app = express();
app.use(express.json());
app.use(cors());


const db=mysql.createConnection({
    host:"localhost",
    user:"root",
    password:"",
    database:"crud_task"
});
db.connect((error)=>{
    if(error) throw error;
    console.log("connected MYSQL");
})

app.post("/register",(request,response)=>{
    const {firstname,lastname,email,password}=request.body;
    // console.log(request.body);
    const insSql="INSERT INTO users(firstname,lastname,email,password) VALUES(?,?,?,?)";

    db.query(insSql, [firstname,lastname,email,password], (error,result)=>{
        if(error) {
            console.error(error);
            return response.status(500).json({
                message:"Database error"
            });
        }
        response.json({
            message:"User registered successfully"
        });
    });

})

app.get("/users",(request,response)=>{
    const selectSql="SELECT firstname,lastname,email FROM users";

    db.query(selectSql, (error,results)=>{
        if(error) {
            console.error(error);
            return response.status(500).json({
                message:"Database error"
            });
        }
        response.json(results);
    });
})

app.listen(3000,()=>{
    console.log("server running on http://localhost:3000");
})