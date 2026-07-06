require('dotenv').config();
const { db, initDatabase } = require('./database/db');
const bcrypt = require('bcryptjs');

async function setup() {
    console.log('🚀 جاري تهيئة قاعدة البيانات...');

    await initDatabase();

    // إضافة الفئات أولاً (بدون معرف محدد - SQLite يولده تلقائياً)
    const categories = [
        { name: 'الإلكترونيات', name_en: 'electronics', icon: 'fa-mobile-alt', description: 'أحدث الهواتف والأجهزة الذكية' },
        { name: 'الأزياء', name_en: 'fashion', icon: 'fa-tshirt', description: 'أناقة عصرية لجميع الأذواق' },
        { name: 'المنزل والديكور', name_en: 'home', icon: 'fa-home', description: 'أثاث وأدوات منزلية فاخرة' },
        { name: 'الجمال والعناية', name_en: 'beauty', icon: 'fa-pump-soap', description: 'منتجات تجميل وعناية شخصية' },
        { name: 'الرياضة', name_en: 'sports', icon: 'fa-running', description: 'معدات رياضية وأدوات تمرين' },
        { name: 'الكتب', name_en: 'books', icon: 'fa-book', description: 'كتب وموارد تعليمية متنوعة' }
    ];

    for (const cat of categories) {
        await new Promise((resolve, reject) => {
            db.run(`INSERT OR IGNORE INTO categories (name, name_en, icon, description) VALUES (?, ?, ?, ?)`,
                [cat.name, cat.name_en, cat.icon, cat.description], (err) => {
                    if (err) reject(err);
                    else resolve();
                });
        });
    }
    console.log('✅ تم إضافة الفئات');

    // جلب معرفات الفئات الفعلية
    const catRows = await new Promise((resolve, reject) => {
        db.all(`SELECT id, name_en FROM categories ORDER BY id`, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });

    // إنشاء خريطة الفئات
    const catMap = {};
    catRows.forEach(row => catMap[row.name_en] = row.id);

    // إضافة المنتجات باستخدام معرفات الفئات الفعلية
    const products = [
        { name: 'هاتف ذكي برو', description: 'هاتف ذكي بشاشة 6.7 بوصة مع كاميرا 108 ميجابكسل', price: 2499, old_price: 2999, category: 'electronics', badge: 'جديد', rating: 4.5, reviews_count: 128, featured: 1 },
        { name: 'سماعات لاسلكية برو', description: 'سماعات مع إلغاء الضوضاء النشط وبطارية 30 ساعة', price: 399, old_price: 499, category: 'electronics', badge: 'خصم 20%', rating: 4.8, reviews_count: 342, featured: 1 },
        { name: 'ساعة ذكية فاخرة', description: 'ساعة ذكية مع تتبع اللياقة وقياس ضربات القلب', price: 899, old_price: 1199, category: 'electronics', badge: 'خصم 25%', rating: 4.6, reviews_count: 89, featured: 0 },
        { name: 'قميص أنيق كلاسيكي', description: 'قميص قطني 100% بتصميم كلاسيكي أنيق', price: 189, old_price: 269, category: 'fashion', badge: 'خصم 30%', rating: 4.9, reviews_count: 85, featured: 1 },
        { name: 'حذاء رياضي فاخر', description: 'حذاء رياضي بتقنية امتصاص الصدمات', price: 349, old_price: null, category: 'fashion', badge: null, rating: 4.4, reviews_count: 156, featured: 0 },
        { name: 'ساعة يد فاخرة', description: 'ساعة يد أنيقة بإطار ستانلس ستيل', price: 599, old_price: 799, category: 'fashion', badge: 'خصم 25%', rating: 4.7, reviews_count: 67, featured: 0 },
        { name: 'كنبة فاخرة 3 مقاعد', description: 'كنبة مخملية فاخرة بتصميم عصري', price: 1899, old_price: null, category: 'home', badge: null, rating: 4.3, reviews_count: 64, featured: 1 },
        { name: 'إضاءة ذكية LED', description: 'إضاءة ذكية قابلة للتحكم عبر التطبيق', price: 129, old_price: 179, category: 'home', badge: 'جديد', rating: 4.2, reviews_count: 89, featured: 0 },
        { name: 'عطر فاخر 100مل', description: 'عطر فاخر برائحة مميزة تدوم طويلاً', price: 450, old_price: 599, category: 'beauty', badge: 'جديد', rating: 4.7, reviews_count: 210, featured: 1 },
        { name: 'مجموعة عناية بالبشرة', description: 'مجموعة كاملة للعناية بالبشرة - 5 منتجات', price: 299, old_price: 399, category: 'beauty', badge: 'خصم 25%', rating: 4.9, reviews_count: 267, featured: 1 },
        { name: 'كريم مرطب فاخر', description: 'كريم مرطب بتركيبة فريدة للبشرة', price: 149, old_price: null, category: 'beauty', badge: null, rating: 4.5, reviews_count: 134, featured: 0 },
        { name: 'أوزان دمبل 20 كجم', description: 'أوزان دمبل قابلة للتعديل مع قفل أمان', price: 299, old_price: 399, category: 'sports', badge: 'خصم 25%', rating: 4.6, reviews_count: 78, featured: 0 }
    ];

    for (const prod of products) {
        const catId = catMap[prod.category];
        if (!catId) {
            console.log(`⚠️ فئة ${prod.category} غير موجودة، تخطي المنتج: ${prod.name}`);
            continue;
        }

        await new Promise((resolve, reject) => {
            db.run(`INSERT OR IGNORE INTO products (name, description, price, old_price, category_id, stock, badge, rating, reviews_count, featured) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [prod.name, prod.description, prod.price, prod.old_price, catId, 100, prod.badge, prod.rating, prod.reviews_count, prod.featured],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                });
        });
    }
    console.log('✅ تم إضافة المنتجات');

    // إنشاء حساب المسؤول
    const adminPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'admin123', 10);
    await new Promise((resolve, reject) => {
        db.run(`INSERT OR IGNORE INTO users (name, email, password, role) VALUES (?, ?, ?, ?)`,
            ['المسؤول', process.env.ADMIN_EMAIL || 'admin@store.com', adminPassword, 'admin'],
            (err) => {
                if (err) reject(err);
                else resolve();
            });
    });
    console.log('✅ تم إنشاء حساب المسؤول');

    console.log('\n🎉 تم الانتهاء من تهيئة قاعدة البيانات بنجاح!');
    console.log('\n📧 بيانات تسجيل الدخول:');
    console.log('   البريد: admin@store.com');
    console.log('   كلمة المرور: admin123');

    db.close();
}

setup().catch(err => {
    console.error('❌ خطأ:', err);
    process.exit(1);
});
