# Event Editor & World Authoring Roadmap

This document outlines the architecture and phased roadmap for building a modern, comprehensive visual event editor and world authoring tool. The design philosophy merges the best concepts from Unreal Blueprint, Unity ECS (Entity Component System), RPG Maker Events, and Behavior Trees.

Instead of the old RPG Maker paradigm (`Map -> Event -> Script`), this engine utilizes a modern Entity Component System approach where events are simply behavior graphs attached to entities or world regions.

---

## 1. Vision & Core Architecture

### 1.1 The Core Concept: Everything is an Entity
In a modern engine, events are not a special hardcoded object. Everything in the world is an Entity. 

```text
World
 |
 +-- Entity (e.g., Old Man)
      |
      +-- Components
      |    ├── Transform
      |    ├── SpriteRenderer
      |    ├── Collider
      |    ├── DialogueComponent
      |    └── InventoryComponent
      |
      +-- Behaviors (The Event Graph)
```
The graph is just one component of an entity. This is how the engine scales from simple NPCs to complex quests, AI, puzzles, bosses, and entire RPG systems.

### 1.2 System Architecture Pipeline
Graphs are not stored as directly executable code. This ensures save compatibility, debugging, replay, undo/redo, version control, and fast execution.

```text
World
 |
Entity Component System
 |
Components
 |
Behavior Graph Runtime
 |
Event VM (Virtual Machine)
 |
Gameplay Systems
```

**Compilation Pipeline:**
`Graph JSON -> Compiler -> Event Bytecode -> Runtime Interpreter`

*(Example: Visual Graph (`ShowText` -> `GiveItem` -> `Teleport`) compiles to bytecode array `[SHOW_TEXT, GIVE_ITEM, TRANSFER_PLAYER]`, which the engine executes.)*

---

## 2. Editor UX & Workflow

The editor UX should mirror professional tools (Unity/Unreal) providing separation between world authoring, entity configuration, behavior scripting, and runtime debugging.

### 2.1 Recommended Editor Layout
```text
================================================
 Toolbar
 [Select] [Paint] [Terrain] [Objects] [Entities] 
 [Triggers] [Lighting] [Play/Test] [Debug]
------------------------------------------------
                 WORLD VIEW
             (Visual Map Editor)
------------------------------------------------
 Inspector              Hierarchy
 Entity                 Entities
 Properties             NPCs
 Components             Triggers
================================================
```

### 2.2 Authoring Workflow
1. **Create Map** -> **Paint Terrain** -> **Place Entities**
2. **Add Components** (e.g., `+ Dialogue`, `+ Quest Giver`, `+ Shop`)
3. **Attach Behaviors** (Use Prefabs/Templates or Create New Graph)
4. **Edit Graph** -> **Play/Test** -> **Debug**

### 2.3 Prefabs and Smart Components
Avoid making users manually wire up common logic.
- **Prefabs/Blueprints**: Save fully configured entities (e.g., `PokemonCenter_Nurse.prefab` with Sprite, Dialogue, HealingStation, Shop components) to drop anywhere.
- **Smart Components**: Instead of building graphs from scratch, add components (`+ Shopkeeper`, `+ Trainer Battle`) that internally own and expose necessary graphs.
- **Templates**: Door Template, Chest Template, NPC Template (auto-creates basic Interaction graphs).

### 2.4 Event Zones & Triggers
Not everything needs to be a physical entity. The engine must support invisible trigger volumes.
- **Trigger Zones**: Rectangles, Circles, Polygons.
- **Trigger Conditions**: Player Enter, Player Exit.
- **Use cases**: Cutscenes, boss fights, music changes, weather zones.

### 2.5 Editor Integration & Debugging
- **Two-Way Navigation**: Click an NPC in the map to open its Behavior Graph. Right-click a "Move Guard" node in the graph and select "Show Owner Entity" to jump the map camera to the guard.
- **Event Visualization**: Map view outlines entities based on logic (Green: has behavior, Blue: has trigger, Red: broken reference).
- **Runtime Debugging Mode**: While running the game in Play Mode, clicking an entity (e.g., Guard NPC) shows its live state:
  - Current State: *Patrolling*
  - Executing Node: *MoveToPosition* (with live visual indicators like `✓` for passed nodes and `▶ running` for active nodes).

---

## 3. The Event Graph (Node Categories & Capabilities)

The Graph Editor is the authoring interface for generating behavior data. 

### 3.1 Trigger Nodes (Event Start)
- **Interaction**: `OnInteract` (Action Button), `OnPlayerTouch`, `OnEventTouch`.
- **System**: `OnAutoRun`, `OnMapEnter`, `OnTick` (Parallel Process), `OnVariableChange`.

### 3.2 Flow Control (The Programming Layer)
- **Branching (If Condition)**: Switch, Variable, Comparison, Inventory, Party, Quest.
- **State**: Switches (Boolean), Variables (Numeric with Math Operations).
- **Loops & Jumps**: While loops, Wait, Goto Checkpoint.

### 3.3 Dialogue System
- **Show Text**: Speaker name, portrait, emotion, text speed, inline animations.
- **Choices**: Branches graph flow (e.g., [YES] / [NO]).
- **Input & Advanced**: Prompt for name/number, text variable injection (`"Go, {pokemon.name}!"`).

### 3.4 Character & Map Control
- **Character Control**: Move Character/NPC, Move Route (sequence), Follow System, Pathfinding (A*, NavMesh), Face Direction, Change Sprite/Animation.
- **Map Control**: Teleport (Transfer Player), Camera Focus/Shake/Zoom/Pan, Environment (Weather, Lighting, Tiles).

### 3.5 RPG Mechanics
- **Battles**: Trainer Battle (Trainer Party logic), Wild Battle (Encounter config), Battle Result Branching (Win/Lose/Escape).
- **Pokemon & Inventory**: Give/Remove Pokemon, Check Pokemon stats, Give/Remove Item, Check Inventory.
- **Quests**: Quest Start, Update Objective, Complete Quest.

### 3.6 Cinematics, Audio & VFX
- **Cutscene System**: Timeline Nodes (Synchronized sequence execution like Unreal Sequencer).
- **Audio/Visual**: Play BGM/Sound, Fade Audio, Play Animation, Particle Effects, Screen Shake/Flash/Fade.

### 3.7 Database, AI & Advanced Scripting
- **Database Queries**: Get Player, Get Pokemon, Get Item, Get Trainer, Get Quest.
- **AI Behavior**: State Machine Nodes (Idle -> Talk), Behavior Tree Nodes (Selector: Chase / Patrol / Idle).
- **Advanced Scripting**: Custom Script Node (Escape hatch for Lua/JS/Rust).

---

## 4. MVP Phased Rollout Plan

Building this level of architecture requires a disciplined rollout:

### Phase 1: Core ECS & Visual Graph Foundation
- Map Editor UX (World View, Inspector, Hierarchy)
- Basic Entity Component System
- Trigger Nodes, Flow Control, Switches, Variables
- Basic Dialogue & Movement

### Phase 2: Gameplay Mechanics Integration
- Prefab/Template System & Smart Components
- Battles & Trainer Configuration
- Inventory & Pokemon Database Interaction
- Shops

### Phase 3: Cinematics, Tooling & Polish
- Cutscene Timeline
- Camera Controls & Animations
- Quests
- Runtime Debugging Mode & Live Graph Visualization

### Phase 4: Advanced Systems
- Behavior Trees & State Machines
- Multiplayer / Networking Nodes
- Custom Scripting Node Integration
- Plugin Architecture
