require('dotenv').config();
const express = require('express');
const session = require('express-session');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const flash = require('connect-flash');
const path = require('path');
const { db, initDatabase } = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// إعدادات EJS + Layouts
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

// Middleware
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'default-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false,
        maxAge: 24 * 60 * 60 * 1000 // 24 ساعة
    }
}));

app.use(flash());

// متغيرات عامة للقوالب
app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.cartCount = req.session.cart ? req.session.cart.reduce((sum, item) => sum + item.qty, 0) : 0;
    res.locals.messages = req.flash();
    next();
});

// ====== الصفحات الرئيسية ======

// الصفحة الرئيسية
app.get('/', async (req, res) => {
    db.all(`SELECT p.*, c.name as category_name, c.name_en as category_en 
        FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id 
        WHERE p.featured = 1 LIMIT 8`, (err, featured) => {

        db.all(`SELECT * FROM categories`, (err2, categories) => {
            db.all(`SELECT p.*, c.name as category_name 
                FROM products p 
                LEFT JOIN categories c ON p.category_id = c.id 
                ORDER BY p.created_at DESC LIMIT 4`, (err3, latest) => {

                res.render('index', {
                    title: 'متجر الأناقة | الرئيسية',
                    featured: featured || [],
                    categories: categories || [],
                    latest: latest || []
                });
            });
        });
    });
});

// صفحة المنتجات
app.get('/products', (req, res) => {
    const category = req.query.category || 'all';
    const search = req.query.search || '';
    const sort = req.query.sort || 'newest';

    let query = `SELECT p.*, c.name as category_name, c.name_en as category_en 
        FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1`;
    let params = [];

    if (category !== 'all') {
        query += ` AND c.name_en = ?`;
        params.push(category);
    }
    if (search) {
        query += ` AND (p.name LIKE ? OR p.description LIKE ?)`;
        params.push(`%${search}%`, `%${search}%`);
    }

    // الترتيب
    const sortOptions = {
        'newest': 'p.created_at DESC',
        'price-low': 'p.price ASC',
        'price-high': 'p.price DESC',
        'rating': 'p.rating DESC',
        'popular': 'p.reviews_count DESC'
    };
    query += ` ORDER BY ${sortOptions[sort] || sortOptions['newest']}`;

    db.all(query, params, (err, products) => {
        db.all(`SELECT * FROM categories`, (err2, categories) => {
            res.render('products', {
                title: 'المنتجات | متجر الأناقة',
                products: products || [],
                categories: categories || [],
                currentCategory: category,
                search: search,
                sort: sort
            });
        });
    });
});

// صفحة تفاصيل المنتج
app.get('/product/:id', (req, res) => {
    const id = req.params.id;
    db.get(`SELECT p.*, c.name as category_name, c.name_en as category_en 
        FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id 
        WHERE p.id = ?`, [id], (err, product) => {

        if (!product) {
            return res.status(404).render('404', { title: 'صفحة غير موجودة' });
        }

        db.all(`SELECT p.*, c.name as category_name 
            FROM products p 
            LEFT JOIN categories c ON p.category_id = c.id 
            WHERE p.category_id = ? AND p.id != ? LIMIT 4`, 
            [product.category_id, id], (err2, related) => {

            db.all(`SELECT r.*, u.name as user_name 
                FROM reviews r 
                LEFT JOIN users u ON r.user_id = u.id 
                WHERE r.product_id = ? ORDER BY r.created_at DESC`, [id], (err3, reviews) => {

                res.render('product-detail', {
                    title: `${product.name} | متجر الأناقة`,
                    product: product,
                    related: related || [],
                    reviews: reviews || []
                });
            });
        });
    });
});

// صفحة السلة
app.get('/cart', (req, res) => {
    const cart = req.session.cart || [];
    let total = 0;
    cart.forEach(item => total += item.price * item.qty);

    res.render('cart', {
        title: 'سلة التسوق | متجر الأناقة',
        cart: cart,
        total: total
    });
});

// إضافة للسلة
app.post('/cart/add', (req, res) => {
    const { productId, name, price, qty = 1 } = req.body;

    if (!req.session.cart) req.session.cart = [];

    const existingItem = req.session.cart.find(item => item.id == productId);
    if (existingItem) {
        existingItem.qty += parseInt(qty);
    } else {
        req.session.cart.push({
            id: productId,
            name: name,
            price: parseFloat(price),
            qty: parseInt(qty)
        });
    }

    req.flash('success', 'تمت إضافة المنتج إلى السلة');
    res.redirect(req.headers.referer || '/');
});

// تحديث كمية المنتج في السلة
app.post('/cart/update', (req, res) => {
    const { productId, qty } = req.body;
    if (req.session.cart) {
        const item = req.session.cart.find(item => item.id == productId);
        if (item) {
            item.qty = parseInt(qty);
            if (item.qty <= 0) {
                req.session.cart = req.session.cart.filter(item => item.id != productId);
            }
        }
    }
    res.json({ success: true });
});

// حذف من السلة
app.post('/cart/remove', (req, res) => {
    const { productId } = req.body;
    if (req.session.cart) {
        req.session.cart = req.session.cart.filter(item => item.id != productId);
    }
    req.flash('success', 'تم حذف المنتج من السلة');
    res.redirect('/cart');
});

// صفحة إتمام الطلب
app.get('/checkout', (req, res) => {
    if (!req.session.user) {
        req.flash('error', 'يرجى تسجيل الدخول أولاً');
        return res.redirect('/login?redirect=/checkout');
    }

    const cart = req.session.cart || [];
    if (cart.length === 0) {
        req.flash('error', 'السلة فارغة');
        return res.redirect('/products');
    }

    let total = 0;
    cart.forEach(item => total += item.price * item.qty);

    res.render('checkout', {
        title: 'إتمام الطلب | متجر الأناقة',
        cart: cart,
        total: total,
        user: req.session.user
    });
});

// معالجة الطلب
app.post('/checkout', (req, res) => {
    if (!req.session.user) {
        return res.redirect('/login');
    }

    const cart = req.session.cart || [];
    if (cart.length === 0) {
        return res.redirect('/products');
    }

    const { fullName, phone, address, city, paymentMethod, notes } = req.body;
    let total = 0;
    cart.forEach(item => total += item.price * item.qty);

    const shippingAddress = `${fullName}, ${phone}, ${address}, ${city}`;

    db.run(`INSERT INTO orders (user_id, total, payment_method, shipping_address, phone, notes) 
        VALUES (?, ?, ?, ?, ?, ?)`,
        [req.session.user.id, total, paymentMethod, shippingAddress, phone, notes],
        function(err) {
            if (err) {
                req.flash('error', 'حدث خطأ أثناء معالجة الطلب');
                return res.redirect('/checkout');
            }

            const orderId = this.lastID;

            // إضافة عناصر الطلب
            const stmt = db.prepare(`INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)`);
            cart.forEach(item => {
                stmt.run(orderId, item.id, item.qty, item.price);
            });
            stmt.finalize();

            // تفريغ السلة
            req.session.cart = [];

            req.flash('success', 'تم إتمام طلبك بنجاح! رقم الطلب: #' + orderId);
            res.redirect('/orders');
        }
    );
});

// صفحة طلباتي
app.get('/orders', (req, res) => {
    if (!req.session.user) {
        req.flash('error', 'يرجى تسجيل الدخول أولاً');
        return res.redirect('/login');
    }

    db.all(`SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC`, 
        [req.session.user.id], (err, orders) => {
        res.render('orders', {
            title: 'طلباتي | متجر الأناقة',
            orders: orders || []
        });
    });
});

// تفاصيل الطلب
app.get('/order/:id', (req, res) => {
    if (!req.session.user) return res.redirect('/login');

    db.get(`SELECT * FROM orders WHERE id = ? AND user_id = ?`, 
        [req.params.id, req.session.user.id], (err, order) => {
        if (!order) return res.redirect('/orders');

        db.all(`SELECT oi.*, p.name as product_name 
            FROM order_items oi 
            LEFT JOIN products p ON oi.product_id = p.id 
            WHERE oi.order_id = ?`, [req.params.id], (err2, items) => {

            res.render('order-detail', {
                title: `طلب #${order.id} | متجر الأناقة`,
                order: order,
                items: items || []
            });
        });
    });
});

// ====== المصادقة ======

// صفحة تسجيل الدخول
app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('login', { title: 'تسجيل الدخول | متجر الأناقة', redirect: req.query.redirect || '/' });
});

app.post('/login', (req, res) => {
    const { email, password, redirect } = req.body;

    db.get(`SELECT * FROM users WHERE email = ?`, [email], async (err, user) => {
        if (!user) {
            req.flash('error', 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
            return res.redirect('/login');
        }

        const bcrypt = require('bcryptjs');
        const valid = await bcrypt.compare(password, user.password);

        if (!valid) {
            req.flash('error', 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
            return res.redirect('/login');
        }

        req.session.user = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role
        };

        req.flash('success', `مرحباً ${user.name}!`);
        res.redirect(redirect || '/');
    });
});

// صفحة التسجيل
app.get('/register', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('register', { title: 'إنشاء حساب | متجر الأناقة' });
});

app.post('/register', async (req, res) => {
    const { name, email, password, phone, address } = req.body;

    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash(password, 10);

    db.run(`INSERT INTO users (name, email, password, phone, address) VALUES (?, ?, ?, ?, ?)`,
        [name, email, hashedPassword, phone, address],
        function(err) {
            if (err) {
                req.flash('error', 'البريد الإلكتروني مستخدم بالفعل');
                return res.redirect('/register');
            }

            req.session.user = {
                id: this.lastID,
                name: name,
                email: email,
                role: 'user'
            };

            req.flash('success', 'تم إنشاء الحساب بنجاح!');
            res.redirect('/');
        }
    );
});

// تسجيل الخروج
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

// الملف الشخصي
app.get('/profile', (req, res) => {
    if (!req.session.user) return res.redirect('/login');

    db.get(`SELECT * FROM users WHERE id = ?`, [req.session.user.id], (err, user) => {
        res.render('profile', {
            title: 'الملف الشخصي | متجر الأناقة',
            user: user
        });
    });
});

app.post('/profile', (req, res) => {
    if (!req.session.user) return res.redirect('/login');

    const { name, phone, address } = req.body;
    db.run(`UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?`,
        [name, phone, address, req.session.user.id],
        (err) => {
            req.session.user.name = name;
            req.flash('success', 'تم تحديث الملف الشخصي');
            res.redirect('/profile');
        }
    );
});

// ====== لوحة التحكم الإدارية ======

const adminAuth = (req, res, next) => {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.redirect('/');
    }
    next();
};

// لوحة التحكم
app.get('/admin', adminAuth, (req, res) => {
    db.get(`SELECT COUNT(*) as count FROM users`, (err, usersCount) => {
        db.get(`SELECT COUNT(*) as count FROM products`, (err2, productsCount) => {
            db.get(`SELECT COUNT(*) as count FROM orders`, (err3, ordersCount) => {
                db.get(`SELECT SUM(total) as total FROM orders WHERE status = 'completed'`, (err4, revenue) => {
                    db.all(`SELECT * FROM orders ORDER BY created_at DESC LIMIT 5`, (err5, recentOrders) => {
                        res.render('admin/dashboard', {
                            title: 'لوحة التحكم | متجر الأناقة',
                            stats: {
                                users: usersCount.count,
                                products: productsCount.count,
                                orders: ordersCount.count,
                                revenue: revenue.total || 0
                            },
                            recentOrders: recentOrders || []
                        });
                    });
                });
            });
        });
    });
});

// إدارة المنتجات
app.get('/admin/products', adminAuth, (req, res) => {
    db.all(`SELECT p.*, c.name as category_name 
        FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id 
        ORDER BY p.created_at DESC`, (err, products) => {
        res.render('admin/products', {
            title: 'إدارة المنتجات | متجر الأناقة',
            products: products || []
        });
    });
});

app.get('/admin/products/add', adminAuth, (req, res) => {
    db.all(`SELECT * FROM categories`, (err, categories) => {
        res.render('admin/product-form', {
            title: 'إضافة منتج | متجر الأناقة',
            product: null,
            categories: categories || []
        });
    });
});

app.post('/admin/products/add', adminAuth, (req, res) => {
    const { name, description, price, old_price, category_id, stock, badge, featured } = req.body;

    db.run(`INSERT INTO products (name, description, price, old_price, category_id, stock, badge, featured) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, description, price, old_price || null, category_id, stock, badge, featured ? 1 : 0],
        function(err) {
            if (err) {
                req.flash('error', 'حدث خطأ أثناء إضافة المنتج');
                return res.redirect('/admin/products/add');
            }
            req.flash('success', 'تم إضافة المنتج بنجاح');
            res.redirect('/admin/products');
        }
    );
});

app.get('/admin/products/edit/:id', adminAuth, (req, res) => {
    db.get(`SELECT * FROM products WHERE id = ?`, [req.params.id], (err, product) => {
        db.all(`SELECT * FROM categories`, (err2, categories) => {
            res.render('admin/product-form', {
                title: 'تعديل منتج | متجر الأناقة',
                product: product,
                categories: categories || []
            });
        });
    });
});

app.post('/admin/products/edit/:id', adminAuth, (req, res) => {
    const { name, description, price, old_price, category_id, stock, badge, featured } = req.body;

    db.run(`UPDATE products SET name = ?, description = ?, price = ?, old_price = ?, 
        category_id = ?, stock = ?, badge = ?, featured = ? WHERE id = ?`,
        [name, description, price, old_price || null, category_id, stock, badge, featured ? 1 : 0, req.params.id],
        (err) => {
            if (err) {
                req.flash('error', 'حدث خطأ أثناء تعديل المنتج');
                return res.redirect(`/admin/products/edit/${req.params.id}`);
            }
            req.flash('success', 'تم تحديث المنتج بنجاح');
            res.redirect('/admin/products');
        }
    );
});

app.post('/admin/products/delete/:id', adminAuth, (req, res) => {
    db.run(`DELETE FROM products WHERE id = ?`, [req.params.id], (err) => {
        req.flash('success', 'تم حذف المنتج بنجاح');
        res.redirect('/admin/products');
    });
});

// إدارة الطلبات
app.get('/admin/orders', adminAuth, (req, res) => {
    db.all(`SELECT o.*, u.name as user_name 
        FROM orders o 
        LEFT JOIN users u ON o.user_id = u.id 
        ORDER BY o.created_at DESC`, (err, orders) => {
        res.render('admin/orders', {
            title: 'إدارة الطلبات | متجر الأناقة',
            orders: orders || []
        });
    });
});

app.post('/admin/orders/update/:id', adminAuth, (req, res) => {
    const { status } = req.body;
    db.run(`UPDATE orders SET status = ? WHERE id = ?`, [status, req.params.id], (err) => {
        req.flash('success', 'تم تحديث حالة الطلب');
        res.redirect('/admin/orders');
    });
});

// إدارة المستخدمين
app.get('/admin/users', adminAuth, (req, res) => {
    db.all(`SELECT * FROM users ORDER BY created_at DESC`, (err, users) => {
        res.render('admin/users', {
            title: 'إدارة المستخدمين | متجر الأناقة',
            users: users || []
        });
    });
});

// ====== API Endpoints ======

// API: قائمة المنتجات
app.get('/api/products', (req, res) => {
    db.all(`SELECT p.*, c.name as category_name FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id`, (err, products) => {
        res.json({ success: true, data: products || [] });
    });
});

// API: تفاصيل منتج
app.get('/api/products/:id', (req, res) => {
    db.get(`SELECT p.*, c.name as category_name FROM products p 
        LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?`, 
        [req.params.id], (err, product) => {
        if (!product) return res.status(404).json({ success: false, message: 'المنتج غير موجود' });
        res.json({ success: true, data: product });
    });
});

// API: الفئات
app.get('/api/categories', (req, res) => {
    db.all(`SELECT * FROM categories`, (err, categories) => {
        res.json({ success: true, data: categories || [] });
    });
});

// صفحة 404
app.use((req, res) => {
    res.status(404).render('404', { title: 'صفحة غير موجودة | متجر الأناقة' });
});

// تهيئة القاعدة والبدء
async function startServer() {
    await initDatabase();

    app.listen(PORT, () => {
        console.log('\n🚀 المتجر الإلكتروني يعمل!');
        console.log(`📍 http://localhost:${PORT}`);
        console.log('\n📧 بيانات الدخول للوحة التحكم:');
        console.log('   البريد: admin@store.com');
        console.log('   كلمة المرور: admin123');
        console.log(`\n🌍 للاستضافة: قم بتشغيل npm run setup ثم npm start\n`);
    });
}

startServer();
