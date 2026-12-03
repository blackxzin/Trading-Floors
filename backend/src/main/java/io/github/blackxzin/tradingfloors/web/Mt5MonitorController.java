package io.github.blackxzin.tradingfloors.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/mt5")
public final class Mt5MonitorController {

    private final Mt5AccountMonitor monitor;

    public Mt5MonitorController(Mt5AccountMonitor monitor) {
        this.monitor = monitor;
    }

    @GetMapping("/monitor")
    public Mt5AccountMonitor.View monitor() {
        return monitor.read();
    }
}
