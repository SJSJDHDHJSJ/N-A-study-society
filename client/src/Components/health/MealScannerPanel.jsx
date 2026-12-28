import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiRequest } from '../../config/api';

const MEAL_TYPES = [
    { id: 'breakfast', label: 'Breakfast', icon: 'fa-sun' },
    { id: 'lunch', label: 'Lunch', icon: 'fa-bowl-food' },
    { id: 'dinner', label: 'Dinner', icon: 'fa-moon' },
    { id: 'snack', label: 'Snack', icon: 'fa-apple-whole' },
];

const PLAN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function getTodayPlanDay() {
    return PLAN_DAYS[(new Date().getDay() + 6) % 7];
}

function createPlanEntryId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getPlanFieldsFromReply(reply) {
    const text = String(reply || '').trim();
    const mealName = text.match(/^(?:meal|dish|recipe)\s*:\s*(.+)$/im)?.[1]?.trim();
    const ingredients = text.match(/^ingredients\s*:\s*([\s\S]*?)(?=^\s*(?:instructions|method|preparation)\s*:|$)/im)?.[1]?.trim();
    const firstLine = text.split(/\r?\n/).find((line) => line.trim()) || '';
    const selectedName = mealName || firstLine;
    const remainingLines = text.split(/\r?\n/)
        .filter((line) => line.trim() && line.trim() !== selectedName)
        .filter((line) => !/^(?:meal|dish|recipe|instructions|method|preparation)\s*:/i.test(line.trim()));
    return {
        mealName: selectedName.replace(/^(?:meal|dish|recipe)\s*:\s*/i, '').slice(0, 120),
        ingredients: (ingredients || remainingLines.join('\n')).slice(0, 1200),
    };
}

function getCycleMealNote(phase) {
    if (phase === 'Menstrual') return 'Choose foods that feel comfortable; an iron-containing option with fruit or vegetables can be a flexible choice.';
    if (phase === 'Follicular') return 'A balanced plate with protein, fiber-rich carbohydrates, and produce can support steady energy.';
    if (phase === 'Estimated fertile window') return 'Pair a satisfying meal with fluids and choose portions that match your appetite.';
    if (phase === 'Luteal') return 'A filling combination of protein and fiber may help keep energy steady between meals.';
    return 'Use your appetite and preferences to guide a balanced, satisfying meal.';
}

function createTinyThumbnail(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxSide = 160;
                const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve('');
                    return;
                }
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.68));
            };
            img.onerror = () => resolve('');
            img.src = String(reader.result || '');
        };
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
    });
}

function MealBreakdownContent({ meal }) {
    return (
        <div className="meal-detail-macros-wrap">
            <div className="meal-detail-macros">
                <div className="meal-macro-stat">
                    <strong>~{meal.estimatedCalories}</strong>
                    <span>kcal</span>
                </div>
                <div className="meal-macro-stat">
                    <strong>{meal.macros?.proteinGrams ?? 0}g</strong>
                    <span>Protein</span>
                </div>
                <div className="meal-macro-stat">
                    <strong>{meal.macros?.carbsGrams ?? 0}g</strong>
                    <span>Carbs</span>
                </div>
                <div className="meal-macro-stat">
                    <strong>{meal.macros?.fatGrams ?? 0}g</strong>
                    <span>Fat</span>
                </div>
            </div>

            {meal.studyEnergyRating && (
                <div className="meal-detail-badge-row">
                    <span className="meal-energy-badge">
                        <i className="fas fa-bolt" /> {meal.studyEnergyRating}
                    </span>
                </div>
            )}

            {Array.isArray(meal.itemsDetected) && meal.itemsDetected.length > 0 && (
                <div className="meal-items-chips">
                    {meal.itemsDetected.map((item, idx) => (
                        <span key={idx}>{item}</span>
                    ))}
                </div>
            )}

            <div className="meal-ai-copy">
                {meal.studyEnergyImpact && (
                    <p className="meal-impact-line">
                        <strong>Study energy:</strong> {meal.studyEnergyImpact}
                    </p>
                )}
                {meal.hydrationTip && (
                    <p className="meal-tip-line">
                        <i className="fas fa-tint" /> {meal.hydrationTip}
                    </p>
                )}
                {meal.gentleSuggestion && (
                    <p className="meal-tip-line">
                        <i className="fas fa-leaf" /> {meal.gentleSuggestion}
                    </p>
                )}
                {meal.cycleContext && (
                    <p className="meal-tip-line">
                        <i className="fas fa-calendar-alt" />
                        Cycle sync: {meal.cycleContext.phase}, day {meal.cycleContext.cycleDay}. {meal.cycleMealNote}
                    </p>
                )}
            </div>
        </div>
    );
}

export function MealDetailStrip({ meal, onClose, onDelete }) {
    if (!meal) return null;

    return (
        <section
            className="autumn-card meal-detail-strip autumn-leaf-corner-br"
            aria-label="Expanded meal nutrition details"
        >
            <div className="meal-strip-head">
                <div className="meal-strip-id">
                    {meal.thumbnail ? (
                        <img
                            src={meal.thumbnail}
                            alt={meal.mealName}
                            className="meal-strip-thumb"
                        />
                    ) : (
                        <span className="meal-strip-thumb-fallback" aria-hidden="true">
                            <i className="fas fa-utensils" />
                        </span>
                    )}
                    <div className="meal-strip-title-group">
                        <div className="meal-strip-meta">
                            <span className="meal-log-badge">{meal.mealType}</span>
                            {meal.studyEnergyRating && (
                                <span className="meal-energy-badge">
                                    <i className="fas fa-bolt" /> {meal.studyEnergyRating}
                                </span>
                            )}
                        </div>
                        <h3>{meal.mealName}</h3>
                    </div>
                </div>

                <div className="meal-strip-actions">
                    <button
                        type="button"
                        className="meal-delete-btn"
                        title="Remove meal log"
                        aria-label={`Remove ${meal.mealName}`}
                        onClick={() => onDelete(meal.id)}
                    >
                        <i className="fas fa-trash" />
                    </button>
                    <button
                        type="button"
                        className="autumn-pomo-settings-btn"
                        onClick={onClose}
                        aria-label="Collapse meal details"
                    >
                        <i className="fas fa-chevron-up" />
                        <span>Collapse</span>
                    </button>
                </div>
            </div>

            <div className="meal-strip-grid">
                <div className="meal-strip-col">
                    <span className="meal-strip-label">Nutrition</span>
                    <div className="meal-detail-macros">
                        <div className="meal-macro-stat">
                            <strong>~{meal.estimatedCalories}</strong>
                            <span>kcal</span>
                        </div>
                        <div className="meal-macro-stat">
                            <strong>{meal.macros?.proteinGrams ?? 0}g</strong>
                            <span>Protein</span>
                        </div>
                        <div className="meal-macro-stat">
                            <strong>{meal.macros?.carbsGrams ?? 0}g</strong>
                            <span>Carbs</span>
                        </div>
                        <div className="meal-macro-stat">
                            <strong>{meal.macros?.fatGrams ?? 0}g</strong>
                            <span>Fat</span>
                        </div>
                    </div>
                    {Array.isArray(meal.itemsDetected) && meal.itemsDetected.length > 0 && (
                        <>
                            <span className="meal-strip-label" style={{ marginTop: '0.2rem' }}>
                                Detected Items
                            </span>
                            <div className="meal-items-chips">
                                {meal.itemsDetected.map((item, idx) => (
                                    <span key={idx}>{item}</span>
                                ))}
                            </div>
                        </>
                    )}
                </div>

                <div className="meal-strip-col meal-strip-col-ai">
                    <span className="meal-strip-label">AI Study-Energy Notes</span>
                    <div className="meal-ai-copy">
                        {meal.studyEnergyImpact && (
                            <p className="meal-impact-line">
                                <strong>Study energy:</strong> {meal.studyEnergyImpact}
                            </p>
                        )}
                        {meal.hydrationTip && (
                            <p className="meal-tip-line">
                                <i className="fas fa-tint" /> {meal.hydrationTip}
                            </p>
                        )}
                        {meal.gentleSuggestion && (
                            <p className="meal-tip-line">
                                <i className="fas fa-leaf" /> {meal.gentleSuggestion}
                            </p>
                        )}
                        {meal.cycleContext && (
                            <p className="meal-tip-line">
                                <i className="fas fa-calendar-alt" />
                                Cycle sync: {meal.cycleContext.phase}, day {meal.cycleContext.cycleDay}. {meal.cycleMealNote}
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default function MealScannerPanel({
    todayStr,
    mealLogs,
    onAddMeal,
    onDeleteMeal,
    showToast,
    cycleContext,
    physicalHealthContext,
    mealPlan = [],
    onMealPlanChange,
    mealShoppingList = [],
    onMealShoppingListChange,
    workoutPlan = [],
    onWorkoutPlanChange,
    cycleSyncEnabled = false,
    onCycleSyncChange,
    expandedMealId: controlledExpandedId,
    onSelectExpandedMeal,
    inlineDetails = true,
}) {
    const fileInputRef = useRef(null);
    const plannerId = useId().replace(/:/g, '');
    const [mealType, setMealType] = useState('lunch');
    const [note, setNote] = useState('');
    const [scanning, setScanning] = useState(false);
    const [scanError, setScanError] = useState('');
    const [internalExpandedId, setInternalExpandedId] = useState(null);
    const [cycleChatInput, setCycleChatInput] = useState('');
    const [cycleChatMessages, setCycleChatMessages] = useState([]);
    const [cycleChatLoading, setCycleChatLoading] = useState(false);
    const [cycleChatError, setCycleChatError] = useState('');
    const [shareCycleMealContext, setShareCycleMealContext] = useState(false);
    const [planDay, setPlanDay] = useState(getTodayPlanDay);
    const [planMealType, setPlanMealType] = useState('breakfast');
    const [planMealName, setPlanMealName] = useState('');
    const [planIngredients, setPlanIngredients] = useState('');
    const [mealPlanError, setMealPlanError] = useState('');
    const [planSlot, setPlanSlot] = useState(null);
    const [hasAiSuggestion, setHasAiSuggestion] = useState(false);
    const [activePlanPanel, setActivePlanPanel] = useState('meals');
    const [isMealPlanEditing, setIsMealPlanEditing] = useState(false);
    const [customMealOpen, setCustomMealOpen] = useState(false);
    const [customMealName, setCustomMealName] = useState('');
    const [customMealIngredients, setCustomMealIngredients] = useState('');
    const [customMealCalories, setCustomMealCalories] = useState('');
    const [customMealError, setCustomMealError] = useState('');
    const [shoppingInput, setShoppingInput] = useState('');
    const [shoppingListError, setShoppingListError] = useState('');
    const [workoutDay, setWorkoutDay] = useState(getTodayPlanDay);
    const [workoutName, setWorkoutName] = useState('');
    const [workoutDuration, setWorkoutDuration] = useState('30');
    const [workoutNotes, setWorkoutNotes] = useState('');
    const [workoutPlanError, setWorkoutPlanError] = useState('');
    const [editingWorkoutId, setEditingWorkoutId] = useState('');

    const safeMealPlan = Array.isArray(mealPlan)
        ? mealPlan.filter((item) =>
              item &&
              typeof item.id === 'string' &&
              PLAN_DAYS.includes(item.day) &&
              MEAL_TYPES.some((type) => type.id === item.mealType) &&
              typeof item.mealName === 'string' &&
              typeof item.ingredients === 'string'
          )
        : [];
    const safeWorkoutPlan = Array.isArray(workoutPlan)
        ? workoutPlan.filter((item) =>
              item &&
              typeof item.id === 'string' &&
              PLAN_DAYS.includes(item.day) &&
              typeof item.workout === 'string' &&
              Number.isInteger(Number(item.duration)) &&
              Number(item.duration) >= 5 &&
              Number(item.duration) <= 300
          )
        : [];
    const safeShoppingList = Array.isArray(mealShoppingList)
        ? mealShoppingList.filter((item) =>
              item &&
              typeof item.id === 'string' &&
              typeof item.name === 'string' &&
              typeof item.checked === 'boolean'
          )
        : [];

    const isControlled = controlledExpandedId !== undefined && typeof onSelectExpandedMeal === 'function';
    const expandedMealId = isControlled ? controlledExpandedId : internalExpandedId;
    const setExpandedMealId = isControlled ? onSelectExpandedMeal : setInternalExpandedId;

    const todayMeals = mealLogs.filter((m) => m.date === todayStr);
    const todayCalories = todayMeals.reduce((sum, m) => sum + Number(m.estimatedCalories || 0), 0);
    const todayProtein = todayMeals.reduce((sum, m) => sum + Number(m.macros?.proteinGrams || 0), 0);
    const selectedMealSlot = planSlot
        ? safeMealPlan.find((item) => item.day === planSlot.day && item.mealType === planSlot.mealType)
        : null;
    const weeklyGroceryMap = new Map();
    safeMealPlan.forEach((item) => {
        item.ingredients.split(/[,;\n]/).forEach((rawIngredient) => {
            const ingredient = rawIngredient.trim();
            const normalizedIngredient = ingredient.toLowerCase();
            if (ingredient && !weeklyGroceryMap.has(normalizedIngredient)) {
                weeklyGroceryMap.set(normalizedIngredient, ingredient);
            }
        });
    });
    const weeklyGroceryItems = [...weeklyGroceryMap.values()];

    const handleFileSelect = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        setScanError('');
        setScanning(true);

        const [thumb, res] = await Promise.all([
            createTinyThumbnail(file),
            (async () => {
                const formData = new FormData();
                formData.append('image', file);
                formData.append('mealType', mealType);
                if (note.trim()) formData.append('note', note.trim());
                return apiRequest('/ai/scan-meal', {
                    method: 'POST',
                    formData,
                    auth: true,
                });
            })(),
        ]);

        setScanning(false);

        if (!res.ok || !res.data?.meal) {
            const errMsg = res.error || 'Could not scan meal photo.';
            setScanError(errMsg);
            showToast('Meal scan failed', errMsg, 'warning');
            return;
        }

        const entry = {
            ...res.data.meal,
            date: todayStr,
            thumbnail: thumb,
            ...(cycleSyncEnabled && cycleContext
                ? {
                      cycleContext: {
                          phase: cycleContext.phase,
                          cycleDay: cycleContext.cycleDay,
                      },
                      cycleMealNote: getCycleMealNote(cycleContext.phase),
                  }
                : {}),
        };
        setNote('');
        onAddMeal(entry);
        setExpandedMealId(entry.id);
        showToast('Meal scanned!', `${entry.mealName} (~${entry.estimatedCalories} kcal)`, 'success');
    };

    const handleAddCustomMeal = (event) => {
        event.preventDefault();
        const mealName = customMealName.trim();
        const calories = customMealCalories.trim() === '' ? 0 : Number(customMealCalories);
        if (!mealName) {
            setCustomMealError('Enter a meal name.');
            return;
        }
        if (!Number.isFinite(calories) || calories < 0 || calories > 10000) {
            setCustomMealError('Enter calories from 0 to 10,000, or leave it blank.');
            return;
        }
        if (typeof onAddMeal !== 'function') {
            setCustomMealError('Saving custom meals is unavailable right now.');
            return;
        }

        const entry = {
            id: createPlanEntryId(),
            date: todayStr,
            mealType,
            mealName,
            estimatedCalories: Math.round(calories),
            macros: { proteinGrams: 0, carbsGrams: 0, fatGrams: 0 },
            itemsDetected: customMealIngredients
                .split(/[,;\n]/)
                .map((item) => item.trim())
                .filter(Boolean)
                .slice(0, 20),
            ...(cycleSyncEnabled && cycleContext
                ? {
                      cycleContext: {
                          phase: cycleContext.phase,
                          cycleDay: cycleContext.cycleDay,
                      },
                      cycleMealNote: getCycleMealNote(cycleContext.phase),
                  }
                : {}),
        };
        onAddMeal(entry);
        setExpandedMealId(entry.id);
        setCustomMealOpen(false);
        setCustomMealName('');
        setCustomMealIngredients('');
        setCustomMealCalories('');
        setCustomMealError('');
        showToast('Meal added', `${mealName} was added to today’s log.`, 'success');
    };

    const toggleExpand = (id) => {
        setExpandedMealId(expandedMealId === id ? null : id);
    };

    const handleUseAiSuggestion = (reply) => {
        const suggestion = getPlanFieldsFromReply(reply);
        const preferredTypes = [planMealType, ...MEAL_TYPES.map((type) => type.id)];
        const selectedSlot = planSlot || {
            day: planDay,
            mealType: preferredTypes.find((typeId) =>
                !safeMealPlan.some((item) => item.day === planDay && item.mealType === typeId)
            ),
        };
        if (!selectedSlot.mealType) {
            setActivePlanPanel('meals');
            setMealPlanError('Choose a meal slot to replace before using this suggestion.');
            showToast('Choose a meal slot', 'All meal slots for this day are filled.', 'warning');
            return;
        }
        setPlanDay(selectedSlot.day);
        setPlanMealType(selectedSlot.mealType);
        setPlanMealName(suggestion.mealName);
        setPlanIngredients(suggestion.ingredients);
        setMealPlanError('');
        setHasAiSuggestion(true);
        setPlanSlot(selectedSlot);
        setActivePlanPanel('meals');
        showToast('Suggestion ready', 'Review the meal and ingredients, then add them to a day.', 'info');
    };

    const handleSelectMealSlot = (day, type) => {
        const existing = safeMealPlan.find((item) => item.day === day && item.mealType === type);
        const keepSuggestion = hasAiSuggestion && !existing;
        setPlanDay(day);
        setPlanMealType(type);
        setPlanSlot({ day, mealType: type });
        if (!keepSuggestion) {
            setPlanMealName(existing?.mealName || '');
            setPlanIngredients(existing?.ingredients || '');
        }
        setHasAiSuggestion(false);
        setMealPlanError('');
    };

    const handleCloseMealEditor = () => {
        setPlanSlot(null);
        setHasAiSuggestion(false);
        setMealPlanError('');
    };

    const handleAddPlannedMeal = (event) => {
        event.preventDefault();
        const name = planMealName.trim();
        const ingredients = planIngredients.trim();
        if (!planSlot || !PLAN_DAYS.includes(planSlot.day) || !MEAL_TYPES.some((item) => item.id === planSlot.mealType)) {
            setMealPlanError('Select a day and meal slot first.');
            return;
        }
        if (!name || !ingredients) {
            setMealPlanError('Enter a meal name and its ingredients before saving.');
            return;
        }
        if (typeof onMealPlanChange !== 'function') {
            setMealPlanError('Meal plan saving is unavailable right now.');
            return;
        }
        const existing = safeMealPlan.find((item) =>
            item.day === planSlot.day && item.mealType === planSlot.mealType
        );
        const entry = {
            id: existing?.id || createPlanEntryId(),
            day: planSlot.day,
            mealType: planSlot.mealType,
            mealName: name.slice(0, 120),
            ingredients: ingredients.slice(0, 1200),
        };
        onMealPlanChange(existing
            ? safeMealPlan.map((item) => item.id === existing.id ? entry : item)
            : [...safeMealPlan, entry]);
        setPlanMealName('');
        setPlanIngredients('');
        setMealPlanError('');
        setPlanSlot(null);
        setHasAiSuggestion(false);
        showToast(existing ? 'Meal plan updated' : 'Meal planned', `${name} saved for ${planSlot.day}.`, 'success');
    };

    const handleRemovePlannedMeal = (id) => {
        if (typeof onMealPlanChange !== 'function') {
            setMealPlanError('Meal plan saving is unavailable right now.');
            return;
        }
        onMealPlanChange(safeMealPlan.filter((item) => item.id !== id));
        if (planSlot && safeMealPlan.some((item) => item.id === id && item.day === planSlot.day && item.mealType === planSlot.mealType)) {
            setPlanSlot(null);
            setPlanMealName('');
            setPlanIngredients('');
            setHasAiSuggestion(false);
        }
    };

    const handleClearMealSlot = () => {
        if (!planSlot) return;
        const existing = safeMealPlan.find((item) =>
            item.day === planSlot.day && item.mealType === planSlot.mealType
        );
        if (existing) {
            handleRemovePlannedMeal(existing.id);
        } else {
            setPlanSlot(null);
            setPlanMealName('');
            setPlanIngredients('');
            setHasAiSuggestion(false);
        }
    };

    const addShoppingItems = (items) => {
        if (typeof onMealShoppingListChange !== 'function') {
            setShoppingListError('Shopping list saving is unavailable right now.');
            return false;
        }
        const existingNames = new Set(safeShoppingList.map((item) => item.name.trim().toLowerCase()));
        const additions = [];
        items.forEach((item) => {
            const name = item.trim().slice(0, 100);
            const normalizedName = name.toLowerCase();
            if (name && !existingNames.has(normalizedName)) {
                existingNames.add(normalizedName);
                additions.push(name);
            }
        });
        if (additions.length === 0) {
            setShoppingListError('Those ingredients are already on your list, or there is nothing to add.');
            return false;
        }
        if (safeShoppingList.length + additions.length > 80) {
            setShoppingListError('The shopping list can hold up to 80 ingredients.');
            return false;
        }
        onMealShoppingListChange([
            ...safeShoppingList,
            ...additions.map((name) => ({
                id: createPlanEntryId(),
                name,
                checked: false,
            })),
        ]);
        setShoppingListError('');
        showToast('Ingredients added', `${additions.length} item${additions.length === 1 ? '' : 's'} added to the shopping list.`, 'success');
        return true;
    };

    const handleAddShoppingItem = (event) => {
        event.preventDefault();
        const name = shoppingInput.trim();
        if (!name) {
            setShoppingListError('Enter an ingredient first.');
            return;
        }
        if (addShoppingItems([name])) setShoppingInput('');
    };

    const handleAddPlannedIngredients = () => {
        addShoppingItems(planIngredients.split(/[,;\n]/));
    };

    const handleToggleShoppingItem = (id) => {
        if (typeof onMealShoppingListChange !== 'function') {
            setShoppingListError('Shopping list saving is unavailable right now.');
            return;
        }
        onMealShoppingListChange(safeShoppingList.map((item) =>
            item.id === id ? { ...item, checked: !item.checked } : item
        ));
    };

    const handleRemoveShoppingItem = (id) => {
        if (typeof onMealShoppingListChange !== 'function') {
            setShoppingListError('Shopping list saving is unavailable right now.');
            return;
        }
        onMealShoppingListChange(safeShoppingList.filter((item) => item.id !== id));
    };

    const handleClearCheckedShoppingItems = () => {
        if (typeof onMealShoppingListChange !== 'function') {
            setShoppingListError('Shopping list saving is unavailable right now.');
            return;
        }
        onMealShoppingListChange(safeShoppingList.filter((item) => !item.checked));
    };

    const handleAddWorkout = (event) => {
        event.preventDefault();
        const name = workoutName.trim();
        const duration = Number(workoutDuration);
        if (!PLAN_DAYS.includes(workoutDay)) {
            setWorkoutPlanError('Choose a valid day.');
            return;
        }
        if (!name) {
            setWorkoutPlanError('Enter a workout or activity first.');
            return;
        }
        if (!Number.isInteger(duration) || duration < 5 || duration > 300) {
            setWorkoutPlanError('Duration must be a whole number from 5 to 300 minutes.');
            return;
        }
        if (typeof onWorkoutPlanChange !== 'function') {
            setWorkoutPlanError('Workout plan saving is unavailable right now.');
            return;
        }
        const entry = {
            id: editingWorkoutId || createPlanEntryId(),
            day: workoutDay,
            workout: name.slice(0, 120),
            duration,
            notes: workoutNotes.trim().slice(0, 300),
        };
        onWorkoutPlanChange(editingWorkoutId
            ? safeWorkoutPlan.map((item) => item.id === editingWorkoutId ? entry : item)
            : [...safeWorkoutPlan, entry]);
        setWorkoutName('');
        setWorkoutNotes('');
        setWorkoutPlanError('');
        setEditingWorkoutId('');
        showToast(editingWorkoutId ? 'Workout updated' : 'Workout planned', `${name} saved for ${workoutDay}.`, 'success');
    };

    const handleEditWorkout = (item) => {
        if (!PLAN_DAYS.includes(item.day)) return;
        setEditingWorkoutId(item.id);
        setWorkoutDay(item.day);
        setWorkoutName(item.workout);
        setWorkoutDuration(String(item.duration));
        setWorkoutNotes(item.notes || '');
        setWorkoutPlanError('');
        setActivePlanPanel('workouts');
    };

    const handleRemoveWorkout = (id) => {
        if (typeof onWorkoutPlanChange !== 'function') {
            setWorkoutPlanError('Workout plan saving is unavailable right now.');
            return;
        }
        onWorkoutPlanChange(safeWorkoutPlan.filter((item) => item.id !== id));
        if (editingWorkoutId === id) {
            setEditingWorkoutId('');
            setWorkoutName('');
            setWorkoutNotes('');
        }
    };

    const handleCycleChatSubmit = async (event) => {
        event.preventDefault();
        const message = cycleChatInput.trim();
        if (!message || cycleChatLoading) return;

        const priorMessages = cycleChatMessages.slice(-8);
        const nextMessages = [...cycleChatMessages, { role: 'user', text: message }].slice(-10);
        setCycleChatMessages(nextMessages);
        setCycleChatInput('');
        setCycleChatError('');
        setCycleChatLoading(true);

        const healthContext = shareCycleMealContext && cycleContext
            ? physicalHealthContext
            : null;

        try {
            const response = await apiRequest('/ai/cycle-meal-chat', {
                method: 'POST',
                body: {
                    message,
                    history: priorMessages,
                    includeHealthContext: Boolean(healthContext),
                    healthContext,
                },
            });
            if (!response.ok || !response.data?.reply) {
                setCycleChatError(response.error || 'Gemini could not reply. Please try again.');
                return;
            }
            setCycleChatMessages([
                ...nextMessages,
                { role: 'assistant', text: response.data.reply },
            ].slice(-10));
        } catch {
            setCycleChatError('Could not reach Gemini. Check your connection and try again.');
        } finally {
            setCycleChatLoading(false);
        }
    };

    return (
        <section className="shell-card meal-scanner-card">
            <div className="meal-scanner-head">
                <h2 className="autumn-card-title meal-scanner-title">
                    <i className="fas fa-utensils autumn-cal-icon" />
                    <span>AI Meal Planner &amp; Scanner</span>
                </h2>
                <span className="meal-today-pill">
                    <i className="fas fa-fire" /> {todayCalories} kcal · {todayProtein}g P
                </span>
            </div>

            <p className="meal-scanner-sub">
                Weekly meal planner &amp; smart nutrition tracking
            </p>

            <div className="health-plan-tabs" role="group" aria-label="Meal and workout planners">
                <button
                    type="button"
                    id={`${plannerId}-meal-tab`}
                    aria-expanded={activePlanPanel === 'meals'}
                    aria-controls={`${plannerId}-meal-panel`}
                    className={`health-plan-tab${activePlanPanel === 'meals' ? ' active' : ''}`}
                    onClick={() => setActivePlanPanel((active) => active === 'meals' ? null : 'meals')}
                >
                    <i className="fas fa-utensils" /> Meal planner
                </button>
                <button
                    type="button"
                    id={`${plannerId}-shopping-tab`}
                    aria-expanded={activePlanPanel === 'shopping'}
                    aria-controls={`${plannerId}-shopping-panel`}
                    className={`health-plan-tab${activePlanPanel === 'shopping' ? ' active' : ''}`}
                    onClick={() => setActivePlanPanel((active) => active === 'shopping' ? null : 'shopping')}
                >
                    <i className="fas fa-basket-shopping" /> Shopping
                </button>
                <button
                    type="button"
                    id={`${plannerId}-workout-tab`}
                    aria-expanded={activePlanPanel === 'workouts'}
                    aria-controls={`${plannerId}-workout-panel`}
                    className={`health-plan-tab${activePlanPanel === 'workouts' ? ' active' : ''}`}
                    onClick={() => setActivePlanPanel((active) => active === 'workouts' ? null : 'workouts')}
                >
                    <i className="fas fa-dumbbell" /> Workouts
                </button>
            </div>

            <section
                id={`${plannerId}-meal-panel`}
                aria-labelledby={`${plannerId}-meal-tab`}
                hidden={activePlanPanel !== 'meals'}
                className="health-plan-tab-panel health-plan-meal-panel"
            >
                <div className="health-plan-heading">
                    <h3>Weekly Menu</h3>
                    <div className="health-plan-heading-actions">
                        <button
                            type="button"
                            onClick={() => setIsMealPlanEditing((editing) => !editing)}
                            aria-label={isMealPlanEditing ? 'Finish editing menu' : 'Edit menu'}
                            aria-pressed={isMealPlanEditing}
                            title={isMealPlanEditing ? 'Finish editing menu' : 'Edit menu'}
                        >
                            <i className={`fas ${isMealPlanEditing ? 'fa-check' : 'fa-pen'}`} />
                        </button>
                        <button
                            type="button"
                            onClick={() => setActivePlanPanel('shopping')}
                            aria-label="Open shopping list"
                            title="Open shopping list"
                        >
                            <i className="fas fa-list" />
                        </button>
                    </div>
                </div>

                {planSlot && (
                    createPortal(
                    <div className="health-plan-modal-backdrop">
                        <button
                            type="button"
                            className="health-plan-modal-dismiss"
                            onClick={handleCloseMealEditor}
                            aria-label="Close meal editor"
                        />
                    <form
                        className="health-plan-editor"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`${plannerId}-meal-editor-title`}
                        onKeyDown={(event) => {
                            if (event.key === 'Escape') handleCloseMealEditor();
                        }}
                        onSubmit={handleAddPlannedMeal}
                    >
                        <div className="health-plan-editor-heading">
                            <strong id={`${plannerId}-meal-editor-title`}>
                                {MEAL_TYPES.find((type) => type.id === planSlot.mealType)?.label} · {planSlot.day}
                            </strong>
                            <button
                                type="button"
                                className="health-plan-close"
                                onClick={handleCloseMealEditor}
                                aria-label="Close meal editor"
                            >
                                <i className="fas fa-times" />
                            </button>
                        </div>
                        <label className="health-plan-wide">
                            Meal name
                            <input
                                type="text"
                                value={planMealName}
                                onChange={(event) => setPlanMealName(event.target.value)}
                                autoFocus
                                maxLength={120}
                                placeholder="e.g. Lentil and spinach bowl"
                                required
                            />
                        </label>
                        <label className="health-plan-wide">
                            Ingredients
                            <textarea
                                value={planIngredients}
                                onChange={(event) => setPlanIngredients(event.target.value)}
                                maxLength={1200}
                                rows={2}
                                placeholder="Add ingredients, separated by commas"
                                required
                            />
                        </label>
                        {mealPlanError && <p className="health-plan-error" role="alert">{mealPlanError}</p>}
                        <div className="health-plan-actions health-plan-wide">
                            <button type="submit" className="health-btn primary">
                                <i className="fas fa-save" />
                                {selectedMealSlot ? 'Save changes' : 'Add meal'}
                            </button>
                            {selectedMealSlot && (
                                <button type="button" className="health-btn" onClick={handleClearMealSlot}>
                                    Clear slot
                                </button>
                            )}
                        </div>
                    </form>
                    </div>,
                    document.body
                    )
                )}

                {customMealOpen && createPortal(
                    <div className="health-plan-modal-backdrop">
                        <button
                            type="button"
                            className="health-plan-modal-dismiss"
                            onClick={() => setCustomMealOpen(false)}
                            aria-label="Close custom meal form"
                        />
                        <form
                            className="health-plan-editor custom-meal-editor"
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby={`${plannerId}-custom-meal-title`}
                            onKeyDown={(event) => {
                                if (event.key === 'Escape') setCustomMealOpen(false);
                            }}
                            onSubmit={handleAddCustomMeal}
                        >
                            <div className="health-plan-editor-heading">
                                <strong id={`${plannerId}-custom-meal-title`}>Add Custom Meal</strong>
                                <button
                                    type="button"
                                    className="health-plan-close"
                                    onClick={() => setCustomMealOpen(false)}
                                    aria-label="Close custom meal form"
                                >
                                    <i className="fas fa-times" />
                                </button>
                            </div>
                            <label className="health-plan-wide">
                                Meal name
                                <input
                                    type="text"
                                    value={customMealName}
                                    onChange={(event) => setCustomMealName(event.target.value)}
                                    maxLength={120}
                                    autoFocus
                                    required
                                />
                            </label>
                            <label>
                                Meal type
                                <select value={mealType} onChange={(event) => setMealType(event.target.value)}>
                                    {MEAL_TYPES.map((type) => (
                                        <option key={type.id} value={type.id}>{type.label}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Calories (optional)
                                <input
                                    type="number"
                                    min="0"
                                    max="10000"
                                    step="1"
                                    value={customMealCalories}
                                    onChange={(event) => setCustomMealCalories(event.target.value)}
                                    placeholder="If known"
                                />
                            </label>
                            <label className="health-plan-wide">
                                Ingredients (optional)
                                <textarea
                                    value={customMealIngredients}
                                    onChange={(event) => setCustomMealIngredients(event.target.value)}
                                    maxLength={1200}
                                    rows={2}
                                    placeholder="Separate ingredients with commas"
                                />
                            </label>
                            {customMealError && <p className="health-plan-error" role="alert">{customMealError}</p>}
                            <div className="health-plan-actions health-plan-wide">
                                <button type="submit" className="health-btn primary">
                                    <i className="fas fa-plus" /> Add meal
                                </button>
                            </div>
                        </form>
                    </div>,
                    document.body
                )}

                <div className="health-plan-week meal-plan-week" aria-label="Weekly meal timetable">
                    {PLAN_DAYS.map((day) => (
                        <section className="health-plan-day" key={day}>
                            <h4>{day}</h4>
                            {MEAL_TYPES.map((type) => {
                                const entry = safeMealPlan.find((item) => item.day === day && item.mealType === type.id);
                                if (type.id === 'snack' && !entry && !isMealPlanEditing) return null;
                                return (
                                    <button
                                        type="button"
                                        key={type.id}
                                        className="health-plan-meal-line"
                                        onClick={() => handleSelectMealSlot(day, type.id)}
                                        aria-label={`${entry ? 'Edit' : 'Add'} ${type.label.toLowerCase()} for ${day}`}
                                        title={entry?.ingredients || `Add ${type.label.toLowerCase()} ingredients`}
                                    >
                                        <span>{type.label}:</span>{' '}
                                        <strong>{entry?.mealName || 'Add meal'}</strong>
                                    </button>
                                );
                            })}
                        </section>
                    ))}
                </div>
                <div className="health-plan-grocery-summary">
                    <div className="health-plan-grocery-heading">
                        <strong>Weekly Grocery List</strong>
                    </div>
                    <p>
                        <i className="fas fa-check" aria-hidden="true" />
                        {weeklyGroceryItems.length
                            ? `${weeklyGroceryItems.slice(0, 10).join(', ')}${weeklyGroceryItems.length > 10 ? `, +${weeklyGroceryItems.length - 10} more` : ''}`
                            : 'Add ingredients to planned meals to build your grocery list.'}
                    </p>
                    {weeklyGroceryItems.length > 0 && (
                        <button
                            type="button"
                            className="health-plan-add-ingredients"
                            onClick={() => addShoppingItems(weeklyGroceryItems)}
                        >
                            Add to shopping list
                        </button>
                    )}
                </div>

            </section>

            <section
                id={`${plannerId}-shopping-panel`}
                aria-labelledby={`${plannerId}-shopping-tab`}
                hidden={activePlanPanel !== 'shopping'}
                className="health-plan-tab-panel"
            >
                <div className="health-plan-heading">
                    <h3>Shopping list</h3>
                    <p>{safeShoppingList.filter((item) => !item.checked).length} ingredients left to get.</p>
                </div>
                <div className="health-plan-shopping">
                    <form className="health-plan-shopping-form" onSubmit={handleAddShoppingItem}>
                        <input
                            type="text"
                            value={shoppingInput}
                            onChange={(event) => setShoppingInput(event.target.value)}
                            maxLength={100}
                            placeholder="Add an ingredient"
                            aria-label="Ingredient to add to shopping list"
                        />
                        <button type="submit" className="health-btn primary">Add</button>
                    </form>
                    {planIngredients.trim() && (
                        <button
                            type="button"
                            className="health-plan-add-ingredients"
                            onClick={handleAddPlannedIngredients}
                        >
                            Add current meal ingredients
                        </button>
                    )}
                    {shoppingListError && <p className="health-plan-error" role="alert">{shoppingListError}</p>}
                    {safeShoppingList.length === 0 ? (
                        <p className="health-plan-empty">Your shopping list is empty.</p>
                    ) : (
                        <ul className="health-plan-shopping-list">
                            {safeShoppingList.map((item) => (
                                <li key={item.id}>
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={item.checked}
                                            onChange={() => handleToggleShoppingItem(item.id)}
                                        />
                                        <span className={item.checked ? 'checked' : ''}>{item.name}</span>
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveShoppingItem(item.id)}
                                        aria-label={`Remove ${item.name} from shopping list`}
                                    >
                                        <i className="fas fa-times" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {safeShoppingList.some((item) => item.checked) && (
                        <button
                            type="button"
                            className="health-plan-clear-checked"
                            onClick={handleClearCheckedShoppingItems}
                        >
                            Clear checked items
                        </button>
                    )}
                </div>
            </section>

            <section
                id={`${plannerId}-workout-panel`}
                aria-labelledby={`${plannerId}-workout-tab`}
                hidden={activePlanPanel !== 'workouts'}
                className="health-plan-tab-panel"
            >
                <div className="health-plan-heading">
                    <h3>Workout week</h3>
                    <p>Choose workout days and enter an activity, duration, and optional note.</p>
                </div>
                <form className="health-plan-form workout-plan-form" onSubmit={handleAddWorkout}>
                    <label>
                        Day
                        <select value={workoutDay} onChange={(event) => setWorkoutDay(event.target.value)}>
                            {PLAN_DAYS.map((day) => <option key={day} value={day}>{day}</option>)}
                        </select>
                    </label>
                    <label>
                        Duration (minutes)
                        <input
                            type="number"
                            min="5"
                            max="300"
                            step="1"
                            value={workoutDuration}
                            onChange={(event) => setWorkoutDuration(event.target.value)}
                            required
                        />
                    </label>
                    <label className="health-plan-wide">
                        Workout or activity
                        <input
                            type="text"
                            value={workoutName}
                            onChange={(event) => setWorkoutName(event.target.value)}
                            maxLength={120}
                            placeholder="e.g. Walk, mobility, or strength session"
                            required
                        />
                    </label>
                    <label className="health-plan-wide">
                        Notes (optional)
                        <textarea
                            value={workoutNotes}
                            onChange={(event) => setWorkoutNotes(event.target.value)}
                            maxLength={300}
                            rows={2}
                            placeholder="Optional reminder"
                        />
                    </label>
                    {workoutPlanError && <p className="health-plan-error" role="alert">{workoutPlanError}</p>}
                    <div className="health-plan-actions health-plan-wide">
                        <button type="submit" className="health-btn primary">
                            <i className={`fas ${editingWorkoutId ? 'fa-save' : 'fa-plus'}`} />
                            {editingWorkoutId ? 'Save workout changes' : 'Add workout'}
                        </button>
                        {editingWorkoutId && (
                            <button
                                type="button"
                                className="health-btn"
                                onClick={() => {
                                    setEditingWorkoutId('');
                                    setWorkoutName('');
                                    setWorkoutNotes('');
                                    setWorkoutPlanError('');
                                }}
                            >
                                Cancel edit
                            </button>
                        )}
                    </div>
                </form>
                <div className="health-plan-week workout-plan-week" aria-label="Weekly workout timetable" tabIndex={0}>
                    {PLAN_DAYS.map((day) => {
                        const entries = safeWorkoutPlan.filter((item) => item.day === day);
                        return (
                            <section className="health-plan-day" key={day}>
                                <h4>{day}</h4>
                                {entries.length === 0 ? (
                                    <p className="health-plan-empty">No workout planned.</p>
                                ) : entries.map((item) => (
                                    <article className="health-plan-entry" key={item.id}>
                                        <div>
                                            <span className="health-plan-tag">{item.duration} min</span>
                                            <strong>{item.workout}</strong>
                                            {item.notes && <p>{item.notes}</p>}
                                        </div>
                                        <div className="health-plan-entry-actions">
                                            <button type="button" onClick={() => handleEditWorkout(item)} aria-label={`Edit ${item.workout}`}>
                                                <i className="fas fa-pen" />
                                            </button>
                                            <button type="button" onClick={() => handleRemoveWorkout(item.id)} aria-label={`Remove ${item.workout}`}>
                                                <i className="fas fa-trash" />
                                            </button>
                                        </div>
                                    </article>
                                ))}
                            </section>
                        );
                    })}
                </div>
            </section>

            <div className="meal-scanner-controls">
                <div className="meal-upload-row">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ display: 'none' }}
                        onChange={handleFileSelect}
                    />
                    <button
                        type="button"
                        className="health-btn primary meal-scan-btn"
                        disabled={scanning}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <i className={`fas ${scanning ? 'fa-spinner fa-spin' : 'fa-camera'}`} />{' '}
                        {scanning ? 'Scanning...' : 'Scan Meal'}
                    </button>
                    <button
                        type="button"
                        className="health-btn meal-custom-btn"
                        onClick={() => {
                            setCustomMealError('');
                            setCustomMealOpen(true);
                        }}
                    >
                        Add Custom Meal
                    </button>
                </div>
                <details className="meal-scan-options">
                    <summary>Scan options</summary>
                    <div className="meal-scan-options-content">
                        <div className="meal-type-pills" role="group" aria-label="Meal type">
                            {MEAL_TYPES.map((type) => (
                                <button
                                    key={type.id}
                                    type="button"
                                    className={`meal-type-pill${mealType === type.id ? ' active' : ''}`}
                                    onClick={() => setMealType(type.id)}
                                >
                                    <i className={`fas ${type.icon}`} /> {type.label}
                                </button>
                            ))}
                        </div>
                        <input
                            type="text"
                            className="meal-note-input"
                            placeholder="Optional scan note (e.g., half portion)"
                            maxLength={140}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                        />
                    </div>
                </details>
            </div>

            {scanError && <p className="meal-scan-error">{scanError}</p>}

            {todayMeals.length > 0 && <div className="meal-log-list">
                <div className="meal-log-head">
                    <span>Logged meals today ({todayMeals.length})</span>
                    <small>{expandedMealId ? 'Showing below' : 'Tap to expand'}</small>
                </div>

                {todayMeals.map((m) => {
                        const isOpen = expandedMealId === m.id;
                        return (
                            <div
                                key={m.id}
                                className={`meal-accordion-item${isOpen ? ' is-open' : ''}`}
                            >
                                <div
                                    className="meal-accordion-trigger"
                                    role="button"
                                    tabIndex={0}
                                    aria-expanded={isOpen}
                                    onClick={() => toggleExpand(m.id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            toggleExpand(m.id);
                                        }
                                    }}
                                >
                                    {m.thumbnail ? (
                                        <img
                                            src={m.thumbnail}
                                            alt={m.mealName}
                                            className="meal-row-thumb"
                                        />
                                    ) : (
                                        <span className="meal-row-thumb-fallback" aria-hidden="true">
                                            <i className="fas fa-utensils" />
                                        </span>
                                    )}

                                    <div className="meal-row-summary">
                                        <div className="meal-row-topline">
                                            <span className="meal-log-badge">{m.mealType}</span>
                                            <strong className="meal-row-name" title={m.mealName}>
                                                {m.mealName}
                                            </strong>
                                        </div>
                                        <small className="meal-row-macros">
                                            ~{m.estimatedCalories} kcal · P {m.macros?.proteinGrams ?? 0}g · C{' '}
                                            {m.macros?.carbsGrams ?? 0}g · F {m.macros?.fatGrams ?? 0}g
                                        </small>
                                    </div>

                                    <div className="meal-row-controls">
                                        <span className="meal-chevron" aria-hidden="true">
                                            <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'}`} />
                                        </span>
                                        <button
                                            type="button"
                                            className="meal-delete-btn"
                                            title="Remove meal log"
                                            aria-label={`Remove ${m.mealName}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (expandedMealId === m.id) setExpandedMealId(null);
                                                onDeleteMeal(m.id);
                                            }}
                                        >
                                            <i className="fas fa-trash" />
                                        </button>
                                    </div>
                                </div>

                                {inlineDetails && isOpen && (
                                    <div className="meal-accordion-body">
                                        <MealBreakdownContent meal={m} />
                                    </div>
                                )}
                            </div>
                        );
                    })}
            </div>}

            {cycleContext && (
                <details className="cycle-meal-tools">
                    <summary><i className="fas fa-wand-magic-sparkles" /> Cycle syncing &amp; Gemini</summary>
                    <label className="meal-cycle-sync">
                        <input
                            type="checkbox"
                            checked={cycleSyncEnabled}
                            onChange={(event) => onCycleSyncChange?.(event.target.checked)}
                        />
                        <span>
                            Add cycle phase to saved meal notes
                            <small>Phase stays out of the AI scan request.</small>
                        </span>
                    </label>
                    <details className="cycle-meal-assistant">
                        <summary>Ask Gemini about meals &amp; cycle syncing</summary>
                        <p className="cycle-meal-assistant-privacy">
                            Your messages always go to Gemini. If you opt in, the Health profile and cycle details, up to 60 dated symptom and energy records each, allergies, up to 40 meals, 50 medication entries, hydration, and up to 50 non-deleted treadmill sessions are also sent. No account name or email is included.
                        </p>
                        <label className="cycle-meal-context-consent">
                            <input
                                type="checkbox"
                                checked={shareCycleMealContext}
                                onChange={(event) => setShareCycleMealContext(event.target.checked)}
                            />
                            Include my Physical Health details with each message
                        </label>
                        <div className="cycle-meal-chat-log" role="log" aria-label="Gemini meal and cycle chat" aria-live="polite">
                            {cycleChatMessages.length === 0 && (
                                <p className="cycle-meal-chat-empty">
                                    Ask for flexible meal ideas, ingredient swaps, or ways to use your meal log. Cycle syncing is a personal planning tool, not a medical rule.
                                </p>
                            )}
                            {cycleChatMessages.map((chatMessage, index) => (
                                <div
                                    key={`${index}-${chatMessage.role}`}
                                    className={`cycle-meal-chat-message ${chatMessage.role}`}
                                >
                                    <strong>{chatMessage.role === 'user' ? 'You' : 'Gemini'}</strong>
                                    <span>{chatMessage.text}</span>
                                    {chatMessage.role === 'assistant' && (
                                        <button
                                            type="button"
                                            className="cycle-meal-use-suggestion"
                                            onClick={() => handleUseAiSuggestion(chatMessage.text)}
                                        >
                                            <i className="fas fa-calendar-plus" /> Use in meal plan
                                        </button>
                                    )}
                                </div>
                            ))}
                            {cycleChatLoading && <p className="cycle-meal-chat-status">Gemini is thinking…</p>}
                        </div>
                        <form className="cycle-meal-chat-form" onSubmit={handleCycleChatSubmit}>
                            <textarea
                                value={cycleChatInput}
                                onChange={(event) => setCycleChatInput(event.target.value)}
                                maxLength={1200}
                                rows={2}
                                placeholder="Ask about meals or cycle-friendly options..."
                                aria-label="Message Gemini about meals and cycle syncing"
                            />
                            <button
                                type="submit"
                                className="health-btn primary"
                                disabled={!cycleChatInput.trim() || cycleChatLoading}
                            >
                                <i className={`fas ${cycleChatLoading ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} />
                                {cycleChatLoading ? 'Thinking…' : 'Ask Gemini'}
                            </button>
                        </form>
                        {cycleChatError && <p className="cycle-meal-chat-error" role="alert">{cycleChatError}</p>}
                    </details>
                </details>
            )}
        </section>
    );
}
