async function createAdmin() {
  try {
    console.log('Attempting to create admin user...');
    
    const API_URL = process.env.API_URL || 'https://darjeeling-bookingdemo.vercel.app';
    const response = await fetch(`${API_URL}/api/auth/register-admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Super Admin',
        email: 'admin@darjeeling.com',
        password: 'securepassword123',
        phone: '9876543210'
      })
    });
    
    const data = await response.json();
    
    if (response.ok) {
      console.log('✅ Admin user created successfully!');
      console.log('Login Email:', data.user.email);
      console.log('Login Password: securepassword123');
    } else {
      console.log('❌ Failed to create admin:', data.message);
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}

createAdmin();
