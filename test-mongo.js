const { MongoClient } = require('mongodb');

const uri = "mongodb://upscale027_db_user:cm9CbOi4UP4sATHI@ac-tqqqeer-shard-00-00.zq9igrq.mongodb.net:27017,ac-tqqqeer-shard-00-01.zq9igrq.mongodb.net:27017,ac-tqqqeer-shard-00-02.zq9igrq.mongodb.net:27017/?ssl=true&replicaSet=atlas-tqqqeer-shard-0&authSource=admin&retryWrites=true&w=majority&appName=DarjeelingCluster";

async function run() {
  console.log("Connecting to MongoDB...");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect();
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } catch (error) {
    console.error("Connection failed:", error);
  } finally {
    await client.close();
  }
}
run();
