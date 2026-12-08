const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Set storage engine
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (file.fieldname === 'featuredImage') {
      cb(null, 'uploads/featured');
    } else if (file.fieldname === 'galleryImages') {
      cb(null, 'uploads/gallery');
    } else if (file.fieldname.startsWith('variantFeaturedImage')) {
      cb(null, 'uploads/variants/featured');
    } else if (file.fieldname.startsWith('variantGalleryImages')) {
      cb(null, 'uploads/variants/gallery');
    } else if (file.fieldname === 'topImage') {
      cb(null, 'uploads/categories/top_image');
    } else if (file.fieldname === 'parentImage') {
      cb(null, 'uploads/categories/parent_image');
    } else if (file.fieldname === 'childImage') {
      cb(null, 'uploads/categories/child_image');
    } else if (file.fieldname === 'profilePicture') {
      cb(null, 'uploads/user/profilePicture');
    } else if (file.fieldname === 'reviewImages') {
      cb(null, 'uploads/reviews/review_images');
    } else if (file.fieldname === 'reviewVideos') {
      cb(null, 'uploads/reviews/review_videos');
    } else {
      cb(new Error('Unexpected field'));
    }
  },
  filename: function (req, file, cb) {
    const uniqueName = `${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  }
});

// Initialize upload
const uploadMiddleware = multer({
  storage: storage,
  limits: { fileSize: 1024 * 1024 * 5 }, // Limit file size to 5MB
  fileFilter: function (req, file, cb) {
    checkFileType(file, cb);
  }
}).any(); // Accept any field names

// Check file type
function checkFileType(file, cb) {
  // Allowed file types
  const filetypes = /jpeg|jpg|png|webp|gif|mp4|webm|mkv/;
  // Check the file extension
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  // Check the MIME type
  const mimetype = filetypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb('Error: Images Only!');
  }
}

// Dedicated memory-storage upload middleware for Reviews (Cloudinary)
const reviewImageTypes = /jpeg|jpg|png|webp|gif/;
const reviewVideoExts = /\.(mp4|webm|mkv)$/;
const reviewVideoMimeTypes = /^(video\/(mp4|webm|x-matroska)|application\/x-matroska)$/;

const reviewFileFilter = (req, file, cb) => {
  const extname = path.extname(file.originalname).toLowerCase();
  const mimetype = (file.mimetype || '').toLowerCase();

  let isAllowed = false;
  if (file.fieldname === 'reviewImages') {
    isAllowed = reviewImageTypes.test(extname) && reviewImageTypes.test(mimetype);
  } else if (file.fieldname === 'reviewVideos') {
    isAllowed = reviewVideoExts.test(extname) && reviewVideoMimeTypes.test(mimetype);
  }

  if (isAllowed) {
    return cb(null, true);
  }

  const err = new Error(
    'Invalid file type. Allowed image types: jpeg, jpg, png, webp, gif. Allowed video types: mp4, webm, mkv.'
  );
  err.statusCode = 400;
  return cb(err);
};

const reviewUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 * 5 }, // Limit file size to 5MB
  fileFilter: reviewFileFilter,
}).fields([
  { name: 'reviewImages', maxCount: 10 },
  { name: 'reviewVideos', maxCount: 5 },
]);

// Dedicated memory-storage upload middleware for User Profile Picture (Cloudinary)
const profilePictureExts = /\.(jpeg|jpg|png|webp|gif)$/;
const profilePictureMimeTypes = /^image\/(jpeg|jpg|png|webp|gif)$/;

const profilePictureUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 * 5 }, // Limit file size to 5MB
  fileFilter: (req, file, cb) => {
    const extname = path.extname(file.originalname || '').toLowerCase();
    const mimetype = (file.mimetype || '').toLowerCase();

    if (profilePictureExts.test(extname) && profilePictureMimeTypes.test(mimetype)) {
      return cb(null, true);
    }

    const err = new Error('Invalid file type. Allowed image types: jpeg, jpg, png, webp, gif.');
    err.statusCode = 400;
    return cb(err);
  },
}).single('profilePicture');

// Middleware to handle form-data without files
const uploadNone = multer().none();

// Error handling middleware
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: 'Multer error: ' + err.message });
  } else if (err) {
    const statusCode = err.statusCode || 500;
    const prefix = statusCode === 400 ? 'Upload error: ' : 'Server error: ';
    return res.status(statusCode).json({ error: prefix + err.message });
  }
  next();
};

module.exports = {
  uploadMiddleware,
  reviewUpload,
  profilePictureUpload,
  uploadNone,
  handleMulterError
};