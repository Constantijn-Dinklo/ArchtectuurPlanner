import dotenv from "dotenv";
dotenv.config(); //First thing that needs to be called before any import

import app from "./app";
import connectDB from "./config/db";


const PORT = process.env.PORT || 3001;


// ✅ Connect to the database
connectDB();

// ✅ Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});