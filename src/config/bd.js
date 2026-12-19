import mongoose from "mongoose";

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected successfully");
  } catch (err) {
    console.error("Error connecting to MongoDB:", err);
    // DB ছাড়া সার্ভার চালালে webhook আসবে কিন্তু কিছু সেভ হবে না, তাই বন্ধ করে দেওয়া
    process.exit(1);
  }

  mongoose.connection.on("disconnected", () => {
    console.error("MongoDB disconnected");
  });

  mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected");
  });
};

export default connectDB;
