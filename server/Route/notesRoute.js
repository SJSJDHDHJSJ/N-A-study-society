const express = require("express");
const Notebook = require("../Models/notebookSchema");
const StudyResources = require("../Models/studyResourcesSchema");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

function formatNotebook(doc) {
  return {
    id: doc.clientId || doc._id.toString(),
    _id: doc._id.toString(),
    title: doc.title,
    folder: doc.folder || "General",
    pinned: Boolean(doc.pinned),
    inRecycleBin: Boolean(doc.inRecycleBin),
    deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    savedAt: (doc.updatedAt || doc.createdAt || new Date()).toISOString(),
    pages: Array.isArray(doc.pages) ? doc.pages : [],
  };
}

// GET /notes/sync -> active pages + bookshelf + recycleBin + links + flashcards
router.get("/sync", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.userId;
    const [resourcesDoc, notebooks] = await Promise.all([
      StudyResources.findOne({ userId }),
      Notebook.find({ userId }).sort({ updatedAt: -1 }),
    ]);

    const bookshelf = [];
    const recycleBin = [];
    for (const nb of notebooks) {
      const formatted = formatNotebook(nb);
      if (nb.inRecycleBin) recycleBin.push(formatted);
      else bookshelf.push(formatted);
    }

    return res.status(200).json({
      activePages: resourcesDoc?.activePages || [],
      resourceLinks: resourcesDoc?.resourceLinks || [],
      flashcards: resourcesDoc?.flashcards || [],
      bookshelf,
      recycleBin,
    });
  } catch (error) {
    console.error("Notes sync error:", error);
    return res.status(500).json({ error: "Failed to load notes workspace." });
  }
});

// PUT /notes/resources -> save activePages, resourceLinks, flashcards
router.put("/resources", authMiddleware, async (req, res) => {
  try {
    const patch = {};
    if (Array.isArray(req.body?.activePages)) patch.activePages = req.body.activePages;
    if (Array.isArray(req.body?.resourceLinks)) patch.resourceLinks = req.body.resourceLinks;
    if (Array.isArray(req.body?.flashcards)) patch.flashcards = req.body.flashcards;

    const updated = await StudyResources.findOneAndUpdate(
      { userId: req.user.userId },
      { $set: patch },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      activePages: updated.activePages,
      resourceLinks: updated.resourceLinks,
      flashcards: updated.flashcards,
    });
  } catch (error) {
    console.error("Save resources error:", error);
    return res.status(500).json({ error: "Failed to save study resources." });
  }
});

// POST /notes/notebooks -> create bookshelf entry
router.post("/notebooks", authMiddleware, async (req, res) => {
  try {
    const { id, title, folder, pinned, pages } = req.body || {};
    const nb = await Notebook.create({
      userId: req.user.userId,
      clientId: typeof id === "string" ? id : `book-${Date.now()}`,
      title: (title || "Untitled Notebook").trim(),
      folder: folder || "General",
      pinned: Boolean(pinned),
      inRecycleBin: false,
      pages: Array.isArray(pages) ? pages : [],
    });
    return res.status(201).json({ notebook: formatNotebook(nb) });
  } catch (error) {
    console.error("Create notebook error:", error);
    return res.status(500).json({ error: "Failed to save notebook." });
  }
});

// PUT /notes/notebooks/:id -> update pin, folder, pages, or move to/from recycle bin
router.put("/notebooks/:id", authMiddleware, async (req, res) => {
  try {
    const lookup = req.params.id;
    const query = {
      userId: req.user.userId,
      $or: [{ clientId: lookup }],
    };
    if (/^[a-f\d]{24}$/i.test(lookup)) {
      query.$or.push({ _id: lookup });
    }

    const patch = {};
    if (typeof req.body?.title === "string") patch.title = req.body.title.trim();
    if (typeof req.body?.folder === "string") patch.folder = req.body.folder;
    if (typeof req.body?.pinned === "boolean") patch.pinned = req.body.pinned;
    if (Array.isArray(req.body?.pages)) patch.pages = req.body.pages;
    if (typeof req.body?.inRecycleBin === "boolean") {
      patch.inRecycleBin = req.body.inRecycleBin;
      patch.deletedAt = req.body.inRecycleBin ? new Date() : null;
    }

    const nb = await Notebook.findOneAndUpdate(query, { $set: patch }, { returnDocument: "after" });
    if (!nb) return res.status(404).json({ error: "Notebook not found." });

    return res.status(200).json({ notebook: formatNotebook(nb) });
  } catch (error) {
    console.error("Update notebook error:", error);
    return res.status(500).json({ error: "Failed to update notebook." });
  }
});

// DELETE /notes/notebooks/:id -> permanent delete
router.delete("/notebooks/:id", authMiddleware, async (req, res) => {
  try {
    const lookup = req.params.id;
    const query = {
      userId: req.user.userId,
      $or: [{ clientId: lookup }],
    };
    if (/^[a-f\d]{24}$/i.test(lookup)) {
      query.$or.push({ _id: lookup });
    }

    await Notebook.findOneAndDelete(query);
    return res.status(200).json({ message: "Notebook permanently deleted." });
  } catch (error) {
    console.error("Delete notebook error:", error);
    return res.status(500).json({ error: "Failed to delete notebook." });
  }
});

// DELETE /notes/recycle-bin -> empty recycle bin
router.delete("/recycle-bin", authMiddleware, async (req, res) => {
  try {
    await Notebook.deleteMany({ userId: req.user.userId, inRecycleBin: true });
    return res.status(200).json({ message: "Recycle bin emptied." });
  } catch (error) {
    console.error("Empty recycle bin error:", error);
    return res.status(500).json({ error: "Failed to empty recycle bin." });
  }
});

module.exports = router;
