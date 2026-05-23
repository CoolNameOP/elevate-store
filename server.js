const express = require('express');
const session = require('express-session');
const setupDatabase = require('./db');

const app = express();
let db;

app.set('view engine', 'ejs');
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
    secret: 'elevate-super-secret-key',
    resave: false,
    saveUninitialized: true
}));

// ГЛОБАЛЕН MIDDLEWARE
app.use((req, res, next) => {
    if (!req.session.cart) req.session.cart = [];
    if (!req.session.wishlist) req.session.wishlist = [];

    res.locals.cart = req.session.cart;
    res.locals.wishlist = req.session.wishlist;
    res.locals.user = req.session.user || null;
    next();
});

async function saveUserData(req) {
    if (req.session.user) {
        await db.run(
            'UPDATE users SET cart_data = ?, wishlist_data = ? WHERE id = ?',
            [JSON.stringify(req.session.cart), JSON.stringify(req.session.wishlist), req.session.user.id]
        );
    }
}

// АКАУНТИ (РЕГИСТРАЦИЯ И ВХОД)

app.get('/register', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('register', { error: null });
});

app.post('/register', async (req, res) => {
    const { name, email, password } = req.body;

    try {
        const existingUser = await db.get('SELECT * FROM users WHERE email = ?', [email]);
        if (existingUser) {
            return res.render('register', { error: 'Имейлът вече е регистриран.' });
        }

        const result = await db.run(
            'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
            [name, email, password] // Директен запис (plain text)
        );

        req.session.user = { id: result.lastID, name: name, email: email, role: 'customer' };
        res.redirect('/');
    } catch (err) {
        console.error("Грешка при регистрация:", err);
        res.render('register', { error: 'Възникна грешка.' });
    }
});

app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('login', { error: null });
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    try {
        const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);

        if (!user || user.password !== password) {
            return res.render('login', { error: 'Грешен имейл или парола.' });
        }

        req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };

        req.session.cart = JSON.parse(user.cart_data || '[]');
        req.session.wishlist = JSON.parse(user.wishlist_data || '[]');

        res.redirect('/');
    } catch (err) {
        console.error("Грешка при вход:", err);
        res.render('login', { error: 'Възникна грешка.' });
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

// АДМИНИСТРАТИВЕН ПАНЕЛ

app.get('/admin', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.status(403).send("Нямате достъп до тази страница.");
    }

    try {
        const orders = await db.all('SELECT * FROM orders ORDER BY created_at DESC');
        for (let order of orders) {
            order.items = await db.all(`
                SELECT oi.quantity, p.name 
                FROM order_items oi
                JOIN products p ON oi.product_id = p.id
                WHERE oi.order_id = ?
            `, [order.id]);
        }

        const reviews = await db.all(`
            SELECT r.*, p.name AS product_name 
            FROM reviews r 
            JOIN products p ON r.product_id = p.id 
            ORDER BY r.created_at DESC
        `);

        const products = await db.all('SELECT * FROM products ORDER BY id DESC');

        res.render('admin', { orders, reviews, products });
    } catch (err) {
        console.error("Грешка при зареждане на админ панела:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

// ДОБАВЯНЕ НА ПРОДУКТ
app.post('/admin/product/add', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send("Отказ.");

    const { name, category, price, imageUrl } = req.body;
    const newId = 'prod_' + Date.now(); // Генерира уникално ID

    try {
        await db.run(
            'INSERT INTO products (id, name, category, price, imageUrl) VALUES (?, ?, ?, ?, ?)',
            [newId, name, category, parseFloat(price), imageUrl]
        );
        res.redirect('/admin');
    } catch (err) {
        console.error("Грешка при добавяне на продукт:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

// ИЗТРИВАНЕ НА ПРОДУКТ
app.post('/admin/product/delete', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send("Отказ.");
    
    const { id } = req.body;

    try {
        await db.run('DELETE FROM reviews WHERE product_id = ?', [id]);
        
        await db.run('DELETE FROM products WHERE id = ?', [id]);

        if (req.session.cart) req.session.cart = req.session.cart.filter(item => item.id !== id);
        if (req.session.wishlist) req.session.wishlist = req.session.wishlist.filter(item => item.id !== id);

        const users = await db.all('SELECT id, cart_data, wishlist_data FROM users');
        for (let u of users) {
            let cart = JSON.parse(u.cart_data || '[]');
            let wishlist = JSON.parse(u.wishlist_data || '[]');
            
            let newCart = cart.filter(item => item.id !== id);
            let newWishlist = wishlist.filter(item => item.id !== id);
            
            if (cart.length !== newCart.length || wishlist.length !== newWishlist.length) {
                await db.run('UPDATE users SET cart_data = ?, wishlist_data = ? WHERE id = ?', 
                    [JSON.stringify(newCart), JSON.stringify(newWishlist), u.id]);
            }
        }

        res.redirect('/admin');
    } catch (err) {
        console.error("Грешка при изтриване на продукт:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

app.post('/admin/review/delete', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send("Отказ.");

    const { id } = req.body;

    try {
        await db.run('DELETE FROM reviews WHERE id = ?', [id]);
        res.redirect('/admin');
    } catch (err) {
        console.error("Грешка при изтриване на ревю:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

app.post('/admin/order/delete', async (req, res) => {
    if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).send("Отказ.");

    const { id } = req.body;

    try {
        await db.run('DELETE FROM order_items WHERE order_id = ?', [id]);

        await db.run('DELETE FROM orders WHERE id = ?', [id]);
        res.redirect('/admin');
    } catch (err) {
        console.error("Грешка при изтриване на поръчка:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

// ОСНОВНИ СТРАНИЦИ И КАТЕГОРИИ

app.get('/', async (req, res) => {
    try {
        const exclusiveProducts = await db.all(`
            SELECT * FROM products 
            WHERE id IN ('prod_1', 'prod_6', 'prod_7')
        `);
        res.render('index', { products: exclusiveProducts });
    } catch (err) {
        console.error("Грешка в началната страница:", err);
        res.status(500).send("Възникна сървърна грешка.");
    }
});

app.get('/aboutUs', (req, res) => res.render('aboutUs'));

app.get('/proteins', async (req, res) => {
    try {
        const products = await db.all('SELECT * FROM products WHERE category = ?', ['protein']);
        res.render('proteins', { products });
    } catch (err) { res.status(500).send("Сървърна грешка."); }
});

app.get('/preworkouts', async (req, res) => {
    try {
        const products = await db.all('SELECT * FROM products WHERE category = ?', ['preworkout']);
        res.render('preworkouts', { products });
    } catch (err) { res.status(500).send("Сървърна грешка."); }
});

app.get('/vitamins', async (req, res) => {
    try {
        const products = await db.all('SELECT * FROM products WHERE category = ?', ['vitamins']);
        res.render('vitamins', { products });
    } catch (err) { res.status(500).send("Сървърна грешка."); }
});

app.get('/accessories', async (req, res) => {
    try {
        const products = await db.all('SELECT * FROM products WHERE category = ?', ['accessories']);
        res.render('accessories', { products });
    } catch (err) { res.status(500).send("Сървърна грешка."); }
});


// ТЪРСАЧКА

app.get('/search', async (req, res) => {
    const searchQuery = req.query.q;

    if (!searchQuery || searchQuery.trim() === '') {
        return res.redirect('/');
    }

    try {
        const searchResults = await db.all(`
            SELECT * FROM products 
            WHERE name LIKE ? OR category LIKE ?
        `, [`%${searchQuery}%`, `%${searchQuery}%`]);

        res.render('search', {
            products: searchResults,
            query: searchQuery
        });
    } catch (err) {
        console.error("Грешка при търсене:", err);
        res.status(500).send("Сървърна грешка.");
    }
});


// КОЛИЧКА

app.get('/cart', (req, res) => {
    res.render('cart', { cartItems: req.session.cart });
});

app.post('/cart/add', async (req, res) => {
    const addedProductId = req.body.productId;

    try {
        const productFromDb = await db.get('SELECT * FROM products WHERE id = ?', [addedProductId]);

        if (productFromDb) {
            const existingCartItem = req.session.cart.find(item => item.id === addedProductId);

            if (existingCartItem) {
                existingCartItem.quantity += 1;
            } else {
                req.session.cart.push({ ...productFromDb, quantity: 1 });
            }
        }

        await saveUserData(req);
        const cartTotalItems = req.session.cart.reduce((total, item) => total + item.quantity, 0);
        res.json({ success: true, cartCount: cartTotalItems });
    } catch (err) {
        res.status(500).json({ success: false });
    }
});

app.post('/cart/update', async (req, res) => {
    const { productId, action } = req.body;
    const item = req.session.cart.find(i => i.id === productId);

    if (item) {
        if (action === 'increase') item.quantity += 1;
        else if (action === 'decrease') {
            item.quantity -= 1;
            if (item.quantity <= 0) {
                req.session.cart = req.session.cart.filter(i => i.id !== productId);
            }
        }
    }
    await saveUserData(req);
    res.json({ success: true });
});

app.post('/cart/remove', async (req, res) => {
    const { productId } = req.body;
    req.session.cart = req.session.cart.filter(item => item.id !== productId);
    await saveUserData(req);
    res.json({ success: true });
});

app.post('/cart/clear', async (req, res) => {
    req.session.cart = [];
    await saveUserData(req);
    res.json({ success: true });
});


// ПЛАЩАНЕ (CHECKOUT)

app.get('/checkout', (req, res) => {
    if (!req.session.cart || req.session.cart.length === 0) {
        return res.redirect('/cart');
    }
    res.render('checkout');
});

app.post('/checkout', async (req, res) => {
    const { name, email, address } = req.body;
    const cart = req.session.cart;

    if (!cart || cart.length === 0) return res.redirect('/cart');

    let total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    try {
        const result = await db.run(
            'INSERT INTO orders (name, email, address, total_price) VALUES (?, ?, ?, ?)',
            [name, email, address, total]
        );

        const orderId = result.lastID;

        for (let item of cart) {
            await db.run(
                'INSERT INTO order_items (order_id, product_id, quantity) VALUES (?, ?, ?)',
                [orderId, item.id, item.quantity]
            );
        }

        req.session.cart = [];
        await saveUserData(req);

        res.send(`
            <div style="text-align:center; padding: 100px; font-family: sans-serif;">
                <h1 style="color: #3E204F;">Thank you for your order!</h1>
                <p>Your order has been successfully saved to the database.</p>
                <a href="/" style="color: #3E204F; text-decoration: underline;">Return to home</a>
            </div>
        `);
    } catch (err) {
        console.error("Грешка при запис на поръчка:", err);
        res.status(500).send("Сървърна грешка при обработка на поръчката.");
    }
});

// РЕВЮТА

app.get('/review', async (req, res) => {
    if (!req.session.user) {
        return res.redirect('/login');
    }

    try {
        const products = await db.all('SELECT id, name FROM products');

        res.render('review', { products: products, success: false });
    } catch (err) {
        console.error("Грешка при зареждане на страницата за ревюта:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

app.post('/review', async (req, res) => {
    if (!req.session.user) return res.redirect('/login');

    const { product_id, rating, comment } = req.body;
    const user_name = req.session.user.name; // Взимаме името директно от сесията

    try {
        // Записваме ревюто в базата данни
        await db.run(
            'INSERT INTO reviews (product_id, user_name, rating, comment) VALUES (?, ?, ?, ?)',
            [product_id, user_name, parseInt(rating), comment]
        );

        // Зареждаме отново формата, но този път показваме съобщение за успех
        const products = await db.all('SELECT id, name FROM products');
        res.render('review', { products: products, success: true });
    } catch (err) {
        console.error("Грешка при запис на ревю:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

// ЛЮБИМИ (WISHLIST)

app.get('/wishlist', async (req, res) => { // Добавен async
    try {
        const validProducts = await db.all('SELECT id FROM products');
        const validIds = validProducts.map(p => p.id);

        req.session.wishlist = req.session.wishlist.filter(item => validIds.includes(item.id));
        
        await saveUserData(req);

        res.render('wishlist', { products: req.session.wishlist });
    } catch (err) {
        console.error("Грешка при зареждане на любими:", err);
        res.status(500).send("Сървърна грешка.");
    }
});

app.post('/wishlist/toggle', async (req, res) => {
    const productId = req.body.productId;

    try {
        const productFromDb = await db.get('SELECT * FROM products WHERE id = ?', [productId]);

        if (!productFromDb) {
            return res.json({ success: false, message: 'Product not found' });
        }

        const existingIndex = req.session.wishlist.findIndex(item => item.id === productId);
        let isFavorited = false;

        if (existingIndex > -1) {
            req.session.wishlist.splice(existingIndex, 1);
        } else {
            req.session.wishlist.push(productFromDb);
            isFavorited = true;
        }

        await saveUserData(req);
        res.json({ success: true, isFavorited: isFavorited });
    } catch (err) {
        console.error("Грешка при промяна на любими:", err);
        res.status(500).json({ success: false });
    }
});


// СТАРТИРАНЕ НА СЪРВЪРА

setupDatabase()
    .then(async (databaseInstance) => {
        db = databaseInstance;

        await db.run(`
            INSERT OR IGNORE INTO users (id, name, email, password, role) 
            VALUES (1, 'Administrator', 'admin@elevate.com', 'admin123', 'admin')
        `);

        const PORT = 3000;
        app.listen(PORT, () => {
            console.log(`Сървърът е стартиран успешно на http://localhost:${PORT}`);
        });
    })
    .catch((err) => {
        console.error("Критична грешка при инициализация на базата данни:", err);
    });