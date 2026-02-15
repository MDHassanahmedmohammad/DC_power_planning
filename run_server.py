# run_server.py
import uvicorn

if __name__ == "__main__":
    print("=" * 60)
    print("Starting Electrical Capacity Planning API Server")
    print("=" * 60)
    print("\nAPI Documentation: http://localhost:8000/docs")
    print("Alternative Docs:  http://localhost:8000/redoc")
    print("\nPress CTRL+C to stop")
    print("=" * 60 + "\n")
    
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)