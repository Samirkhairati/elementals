// Importing this module registers every built-in command handler.
import "./dialogue";
import "./flow";
import "./state";
import "./character";
import "./screen";
import "./script";
import "./saves";
import "./scenes";

export { COMMAND_HANDLERS, registerCommandHandler, unregisterCommandHandler } from "./registry";
