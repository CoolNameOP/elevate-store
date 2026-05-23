const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');

const initialProducts = [
    // ПРОТЕИНИ
    { id: 'prod_1', name: 'ELEVATE Whey Protein Isolate (Chocolate)', price: 69.99, imageUrl: '/images/ProteinIso.jpg', category: 'protein' },
    { id: 'prod_2', name: 'ELEVATE Vegan Clear Protein (Tropical Punch)', price: 44.99, imageUrl: '/images/ProteinVegan.jpg', category: 'protein' },
    { id: 'prod_3', name: 'ELEVATE Micellar Casein (Rich Chocolate)', price: 64.99, imageUrl: '/images/cassein.jpg', category: 'protein' },

    // PRE-WORKOUTS
    { id: 'prod_4', name: 'ELEVATE Essential Pre-Workout (Blue Raspberry)', price: 39.99, imageUrl: '/images/EssentialPre.jpg', category: 'preworkout' },
    { id: 'prod_5', name: 'ELEVATE Peak Performance Pre-Workout (Blue Raspberry)', price: 39.99, imageUrl: '/images/PeakPerfPre.jpg', category: 'preworkout' },

    // ВИТАМИНИ
    { id: 'prod_6', name: 'ELEVATE Magnesium Glycinate', price: 34.99, imageUrl: '/images/Magnesium.jpg', category: 'vitamins' },
    { id: 'prod_7', name: 'ELEVATE Premium Omega 3', price: 19.99, imageUrl: '/images/Omega3.jpg', category: 'vitamins' },

    // АКСЕСОАРИ 
    { id: 'prod_8', name: 'ELEVATE Resistance Bands (Set of 5)', price: 29.99, imageUrl: '/images/ResistanceBands.jpg', category: 'accessories' },
    { id: 'prod_9', name: 'ELEVATE Straps (Black)', price: 39.99, imageUrl: '/images/Straps.jpg', category: 'accessories' }
];

async function setupDatabase() {
    const db = await open({
        filename: './elevate.sqlite',
        driver: sqlite3.Database
    });

    await db.exec(`
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            price REAL NOT NULL,
            imageUrl TEXT NOT NULL,
            category TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT DEFAULT 'customer',
            cart_data TEXT DEFAULT '[]',
            wishlist_data TEXT DEFAULT '[]',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            address TEXT NOT NULL,
            total_price REAL NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            product_id TEXT NOT NULL,
            quantity INTEGER NOT NULL,
            FOREIGN KEY (order_id) REFERENCES orders(id),
            FOREIGN KEY (product_id) REFERENCES products(id)
        );

        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id TEXT NOT NULL,
            user_name TEXT NOT NULL,
            rating INTEGER NOT NULL,
            comment TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    const result = await db.get('SELECT COUNT(*) as count FROM products');
    
    if (result.count === 0) {
        console.log('Базата данни е празна. Започва добавяне на продукти...');
        
        const stmt = await db.prepare('INSERT INTO products (id, name, price, imageUrl, category) VALUES (?, ?, ?, ?, ?)');
        
        for (const product of initialProducts) {
            await stmt.run(product.id, product.name, product.price, product.imageUrl, product.category);
        }
        
        await stmt.finalize();
        console.log('Продуктите са успешно добавени в SQL базата данни.');
    } else {
        console.log('Базата данни вече съдържа продукти. Пропускане на инициализацията.');
    }

    return db;
}

module.exports = setupDatabase;